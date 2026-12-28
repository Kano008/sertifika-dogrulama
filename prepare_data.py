import csv
import json
import secrets
from pathlib import Path
import qrcode

# --- DOSYA YOLLARI ---
SETTINGS_PATH = Path("settings.json")
CSV_PATH = Path("katilimcilar.csv")
QR_DIR = Path("qr_codes")
DOCS_DIR = Path("docs")
CERTS_JSON = DOCS_DIR / "certs.json"
TSV_PATH = Path("illustrator_data.tsv")
MAIL_LIST_PATH = Path("mail_list.csv")
# ---------------------


def load_json(path: Path) -> dict:
    if path.exists():
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def generate_doc_no(prefix: str, existing_ids: set) -> str:
    while True:
        code = secrets.token_hex(4).upper()
        doc_no = f"{prefix}-{code}"
        if doc_no not in existing_ids:
            return doc_no


def main():
    settings = load_json(SETTINGS_PATH)
    course = settings.get("egitim", "").strip()
    date = settings.get("tarih", "").strip()
    prefix = settings.get("prefix", "SRT-2026").strip()
    base_url = settings.get("base_url", "").strip()

    QR_DIR.mkdir(exist_ok=True)
    DOCS_DIR.mkdir(exist_ok=True)

    records = load_json(CERTS_JSON)
    rows_for_ai = []
    mail_rows = []

    with open(CSV_PATH, "r", encoding="utf-8-sig", newline="") as f:
        sample = f.read(1024)
        f.seek(0)
        delimiter = ";" if ";" in sample and "," not in sample else ","
        reader = csv.DictReader(f, delimiter=delimiter)

        for row in reader:
            norm = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
            name = norm.get("isim") or norm.get("ad soyad") or norm.get("name") or ""
            email = norm.get("email") or norm.get("mail") or norm.get("e-posta") or norm.get("eposta") or ""
            if not name:
                continue
            if not email:
                print(f"UYARI: '{name}' için e-posta adresi bulunamadı (katilimcilar.csv sütun adlarını kontrol et).")

            doc_no = generate_doc_no(prefix, set(records.keys()))
            verify_url = f"{base_url}?id={doc_no}"

            # QR kod üret
            qr = qrcode.QRCode(
                version=1,
                error_correction=qrcode.constants.ERROR_CORRECT_M,
                box_size=12,
                border=1,
            )
            qr.add_data(verify_url)
            qr.make(fit=True)
            qr_path = QR_DIR / f"{doc_no}.png"
            qr.make_image(fill_color="black", back_color="white").save(qr_path)

            # GitHub Pages için (herkese açık — email YOK)
            records[doc_no] = {
                "isim": name,
                "egitim": course,
                "tarih": date,
            }

            rows_for_ai.append((doc_no, name, str(qr_path.resolve()), date))
            mail_rows.append((doc_no, name, email, course))
            print(f"Hazırlandı: {doc_no} - {name}")

    # 1. Public doğrulama verisi
    with open(CERTS_JSON, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, indent=2)

    # 2. Illustrator verisi
    with open(TSV_PATH, "w", encoding="utf-8", newline="") as f:
        for doc_no, name, qr_abs_path, cert_date in rows_for_ai:
            f.write(f"{doc_no}\t{name}\t{qr_abs_path}\t{cert_date}\n")

    # 3. Özel mail listesi (GitHub'a yükleme!)
    write_header = not MAIL_LIST_PATH.exists()
    with open(MAIL_LIST_PATH, "a", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        if write_header:
            writer.writerow(["doc_no", "isim", "email", "egitim"])
        writer.writerows(mail_rows)

    print(f"\nTamamlandı! {len(rows_for_ai)} kayıt işlendi.")


if __name__ == "__main__":
    main()
