import csv
import getpass
import json
import smtplib
import ssl
import time
from email.message import EmailMessage
from pathlib import Path
from typing import Optional


# --- AYARLAR ---
SETTINGS_PATH = Path("settings.json")
MAIL_LIST_PATH = Path("mail_list.csv")
OUTPUT_DIR = Path("output")
SENT_LOG_PATH = Path("sent_log.txt")

SMTP_SERVER = "smtp.gmail.com"
SMTP_PORT = 465

# True iken mail göndermez, sadece kime hangi dosyanın gideceğini ekrana yazar.
# Test ettikten sonra False yapıp gerçek gönderimi başlatabilirsin.
DRY_RUN = False

# Gönderimler arası bekleme (saniye) — spam filtresine takılmamak için
DELAY_SECONDS = 2
# ---------------


def load_settings() -> dict:
    if SETTINGS_PATH.exists():
        with open(SETTINGS_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def load_sent_ids() -> set:
    if not SENT_LOG_PATH.exists():
        return set()
    with open(SENT_LOG_PATH, "r", encoding="utf-8") as f:
        return {line.strip() for line in f if line.strip()}


def mark_as_sent(doc_no: str):
    with open(SENT_LOG_PATH, "a", encoding="utf-8") as f:
        f.write(doc_no + "\n")


def find_certificate_file(doc_no: str) -> Optional[Path]:
    matches = sorted(OUTPUT_DIR.glob(f"{doc_no}_*"))
    for path in matches:
        if path.suffix.lower() in {".pdf", ".png", ".jpg", ".jpeg"}:
            return path
    return None


def build_message(sender_email: str, to_email: str, name: str, doc_no: str, course: str, cert_date: str, verify_url: str, attachment: Path) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = sender_email
    msg["To"] = to_email
    msg["Subject"] = f"{course} - Katılım Sertifikanız"

    body = f"""Merhaba {name},

{cert_date} tarihinde gerçekleştirilen {course} etkinliğimize katılımınız için teşekkür ederiz.

Sertifikanız bu e-postanın ekindedir. Belgenizi aşağıdaki bilgilerle çevrimiçi olarak doğrulayabilirsiniz:

Belge No: {doc_no}
Doğrulama Linki: {verify_url}

Başarılar dileriz.
"""
    msg.set_content(body)

    # Eki yükle
    data = attachment.read_bytes()
    ext = attachment.suffix.lower()
    if ext == ".pdf":
        maintype, subtype = "application", "pdf"
    elif ext == ".png":
        maintype, subtype = "image", "png"
    else:
        maintype, subtype = "image", "jpeg"

    msg.add_attachment(data, maintype=maintype, subtype=subtype, filename=attachment.name)
    return msg


def main():
    if not MAIL_LIST_PATH.exists():
        print("Hata: mail_list.csv bulunamadı.")
        return

    settings = load_settings()
    default_course = settings.get("egitim", "Eğitim")
    cert_date = settings.get("tarih", "")
    base_url = settings.get("base_url", "").strip()

    sent_ids = load_sent_ids()
    to_send = []

    with open(MAIL_LIST_PATH, "r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            doc_no = (row.get("doc_no") or "").strip()
            name = (row.get("isim") or "").strip()
            email = (row.get("email") or row.get("mail") or "").strip()
            course = (row.get("egitim") or default_course).strip()

            if not doc_no:
                continue
            if doc_no in sent_ids:
                print(f"Atlandı (zaten gönderildi): {doc_no} - {name}")
                continue
            if not email:
                print(f"UYARI: E-posta adresi boş -> {doc_no} ({name}) — atlandı.")
                continue

            cert_file = find_certificate_file(doc_no)
            if not cert_file:
                print(f"UYARI: Sertifika dosyası bulunamadı -> {doc_no} ({name})")
                continue

            verify_url = f"{base_url}?id={doc_no}" if base_url else doc_no
            to_send.append((doc_no, name, email, course, verify_url, cert_file))

    if not to_send:
        print("Gönderilecek yeni sertifika yok.")
        return

    print(f"\nToplam {len(to_send)} mail hazır.")

    if DRY_RUN:
        print("\n--- DRY_RUN MODU (Gerçek mail gönderilmedi) ---")
        for doc_no, name, email, course, verify_url, cert_file in to_send:
            print(f"-> {email} | {name} | Ek: {cert_file.name} | Link: {verify_url}")
        print("\nKontrol tamamsa send_emails.py içindeki DRY_RUN = False yapıp tekrar çalıştır.")
        return

    sender_email = input("Gönderen Gmail adresiniz: ").strip()
    app_password = getpass.getpass("Gmail Uygulama Şifresi (16 haneli): ").replace(" ", "")

    context = ssl.create_default_context()
    with smtplib.SMTP_SSL(SMTP_SERVER, SMTP_PORT, context=context) as server:
        server.login(sender_email, app_password)
        for i, (doc_no, name, email, course, verify_url, cert_file) in enumerate(to_send, start=1):
            try:
                msg = build_message(sender_email, email, name, doc_no, course, cert_date, verify_url, cert_file)
                server.send_message(msg)
                mark_as_sent(doc_no)
                print(f"[{i}/{len(to_send)}] Gönderildi: {email} ({doc_no})")
            except Exception as e:
                print(f"[{i}/{len(to_send)}] HATA ({email} - {doc_no}): {e}")

            if i < len(to_send):
                time.sleep(DELAY_SECONDS)

    print("\nTüm gönderim işlemi tamamlandı.")


if __name__ == "__main__":
    main()

