#target illustrator

(function () {
    if (app.documents.length === 0) {
        alert("Lütfen önce sertifika taslağınızı (.ai) Illustrator'da açın.");
        return;
    }

    var doc = app.activeDocument;

    // --- AYARLAR ---
    var EXPORT_FORMAT = "PDF"; // "PDF" veya "PNG"
    var PNG_SCALE = 200;       // PNG ise yüzde ölçek (200 ≈ 144-150 DPI, 416 ≈ 300 DPI)
    var AUTO_FIT_NAME = true;  // Uzun isimleri otomatik küçült
    var MAX_NAME_WIDTH_PT = 500; // Punto cinsinden maksimum isim genişliği
    // ---------------

    var tsvFile = File.openDialog("illustrator_data.tsv dosyasını seçin", "*.tsv");
    if (!tsvFile) return;

    var outFolder = Folder.selectDialog("Sertifikaların kaydedileceği output klasörünü seçin");
    if (!outFolder) return;

    function getItemByName(collection, itemName) {
        try {
            return collection.getByName(itemName);
        } catch (e) {
            return null;
        }
    }

    var nameFrame = getItemByName(doc.textFrames, "AD_SOYAD");
    var docNoFrame = getItemByName(doc.textFrames, "BELGE_NO");
    var qrPlaceholder = getItemByName(doc.pageItems, "QR_ALANI");

    if (!nameFrame || !docNoFrame || !qrPlaceholder) {
        alert("Taslakta şu 3 isimlendirilmiş öğe bulunmalı:\n- AD_SOYAD (Metin)\n- BELGE_NO (Metin)\n- QR_ALANI (Dikdörtgen)");
        return;
    }

    // Orijinal değerleri yedekle
    var originalName = nameFrame.contents;
    var originalDocNo = docNoFrame.contents;
    var originalFontSize = nameFrame.textRange.characterAttributes.size;

    // QR_ALANI sınırları: [sol, üst, sağ, alt]
    var qrBounds = qrPlaceholder.geometricBounds;
    var qrLeft = qrBounds[0];
    var qrTop = qrBounds[1];
    var qrWidth = qrBounds[2] - qrBounds[0];
    var qrHeight = qrBounds[1] - qrBounds[3];

    // TSV oku
    tsvFile.encoding = "UTF-8";
    if (!tsvFile.open("r")) {
        alert("TSV dosyası okunamadı.");
        return;
    }

    var count = 0;

    while (!tsvFile.eof) {
        var line = tsvFile.readln();
        if (!line || line.replace(/\s+/g, "") === "") continue;

        var parts = line.split("\t");
        if (parts.length < 3) continue;

        var docNo = parts[0];
        var fullName = parts[1];
        var qrPath = parts[2];

        // 1. İsim ve font boyutunu ayarla
        nameFrame.textRange.characterAttributes.size = originalFontSize;
        nameFrame.contents = fullName;

        if (AUTO_FIT_NAME) {
            app.redraw();
            while (nameFrame.width > MAX_NAME_WIDTH_PT && nameFrame.textRange.characterAttributes.size > 10) {
                nameFrame.textRange.characterAttributes.size -= 1;
            }
        }

        // 2. Belge numarasını yaz
        docNoFrame.contents = "Belge No: " + docNo;

        // 3. QR kodu yerleştir ve QR_ALANI içine oturt
        var placedQR = null;
        var qrFile = new File(qrPath);
        if (qrFile.exists) {
            placedQR = doc.placedItems.add();
            placedQR.file = qrFile;
            placedQR.width = qrWidth;
            placedQR.height = qrHeight;
            placedQR.position = [qrLeft, qrTop];
        }

        app.redraw();

        // 4. Dışa aktar
        var safeName = fullName.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ _-]/g, "").replace(/\s+/g, "_");
        var baseOutName = docNo + "_" + safeName;

        if (EXPORT_FORMAT === "PNG") {
            var pngFile = new File(outFolder.fsName + "/" + baseOutName + ".png");
            var pngOpts = new ExportOptionsPNG24();
            pngOpts.horizontalScale = PNG_SCALE;
            pngOpts.verticalScale = PNG_SCALE;
            pngOpts.artBoardClipping = true;
            pngOpts.transparency = false;
            doc.exportFile(pngFile, ExportType.PNG24, pngOpts);
        } else {
            var pdfFile = new File(outFolder.fsName + "/" + baseOutName + ".pdf");
            var pdfOpts = new PDFSaveOptions();
            pdfOpts.preserveEditability = false;
            pdfOpts.compatibility = PDFCompatibility.ACROBAT5;
            doc.saveAs(pdfFile, pdfOpts);
        }

        // Bir sonraki kayıt için QR'ı kaldır
        if (placedQR) placedQR.remove();
        count++;
    }

    tsvFile.close();

    // Taslağı eski haline getir
    nameFrame.textRange.characterAttributes.size = originalFontSize;
    nameFrame.contents = originalName;
    docNoFrame.contents = originalDocNo;
    app.redraw();

    alert("Tamamlandı! " + count + " sertifika dışa aktarıldı.");
})();

