#target illustrator

(function () {
    if (app.documents.length === 0) {
        alert("Lütfen önce sertifika taslağınızı (.ai) Illustrator'da açın.");
        return;
    }

    var doc = app.activeDocument;

    // --- AYARLAR ---
    var NAME_PLACEHOLDER = "{NAME}";
    var DATE_PLACEHOLDER = "{DATE}";
    var EXPORT_FORMAT = "PDF";     // "PDF" veya "PNG"
    var PNG_SCALE = 200;           // PNG ise yüzde ölçek
    var AUTO_FIT_TITLE = true;     // Sadece tek başına "{NAME}" olan büyük kutuyu küçült
    var MAX_TITLE_WIDTH_PT = 600;  // Büyük isim kutusu için maksimum genişlik (punto)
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

    function findPlaceholderFrames(placeholder) {
        var list = [];
        for (var t = 0; t < doc.textFrames.length; t++) {
            var tf = doc.textFrames[t];
            if (tf.contents.indexOf(placeholder) !== -1) {
                var isStandalone = (tf.contents.replace(/^\s+|\s+$/g, "") === placeholder);
                list.push({
                    frame: tf,
                    origSize: tf.textRange.characterAttributes.size,
                    isStandalone: isStandalone
                });
            }
        }
        return list;
    }

    // İlk kez {NAME} veya {DATE} yerine değer yazarken içteki ilk harfin ('N' / 'D') stilini korur
    function replacePlaceholderUsingInnerStyle(frame, startIdx, oldLen, newText) {
        for (var i = startIdx + oldLen - 1; i > startIdx + 1; i--) {
            frame.characters[i].remove();
        }
        frame.characters[startIdx].remove();
        frame.characters[startIdx].contents = newText;
    }

    // Dışa aktarımdan sonra yer tutucuyu stili koruyarak geri yükler
    function replaceRangeKeepStyle(frame, startIdx, oldLen, newText) {
        for (var i = startIdx + oldLen - 1; i > startIdx; i--) {
            frame.characters[i].remove();
        }
        frame.characters[startIdx].contents = newText;
    }

    var nameTargets = findPlaceholderFrames(NAME_PLACEHOLDER);
    var dateTargets = findPlaceholderFrames(DATE_PLACEHOLDER);
    var docNoFrame = getItemByName(doc.textFrames, "BELGE_NO");
    var qrPlaceholder = getItemByName(doc.pageItems, "QR_ALANI");

    if (nameTargets.length === 0 || !docNoFrame || !qrPlaceholder) {
        alert(
            "Taslakta şunlar bulunmalı:\n" +
            "- En az bir adet {NAME} metni (bulunan: " + nameTargets.length + ")\n" +
            "- BELGE_NO (Metin kutusu adı)\n" +
            "- QR_ALANI (Dikdörtgen adı)"
        );
        return;
    }

    var originalDocNo = docNoFrame.contents;

    var qrBounds = qrPlaceholder.geometricBounds;
    var qrLeft = qrBounds[0];
    var qrTop = qrBounds[1];
    var qrWidth = qrBounds[2] - qrBounds[0];
    var qrHeight = qrBounds[1] - qrBounds[3];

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
        var certDate = parts.length >= 4 ? parts[3] : "";

        // Geri yükleme sırasını takip et (aynı kutuda {NAME} ve {DATE} olsa bile indeks kaymaz)
        var applied = [];

        // 1. Tüm {DATE} alanlarını güncelle
        if (certDate !== "") {
            for (var d = 0; d < dateTargets.length; d++) {
                var dItem = dateTargets[d];
                var dIdx = dItem.frame.contents.indexOf(DATE_PLACEHOLDER);
                if (dIdx !== -1) {
                    replacePlaceholderUsingInnerStyle(dItem.frame, dIdx, DATE_PLACEHOLDER.length, certDate);
                    applied.push({
                        frame: dItem.frame,
                        idx: dIdx,
                        newLen: certDate.length,
                        placeholder: DATE_PLACEHOLDER,
                        origSize: dItem.origSize,
                        isStandalone: false
                    });
                }
            }
        }

        // 2. Tüm {NAME} alanlarını güncelle (hem üst başlık hem alt cümle)
        for (var k = 0; k < nameTargets.length; k++) {
            var nItem = nameTargets[k];
            var nIdx = nItem.frame.contents.indexOf(NAME_PLACEHOLDER);
            if (nIdx !== -1) {
                replacePlaceholderUsingInnerStyle(nItem.frame, nIdx, NAME_PLACEHOLDER.length, fullName);

                if (AUTO_FIT_TITLE && nItem.isStandalone) {
                    nItem.frame.textRange.characterAttributes.size = nItem.origSize;
                    app.redraw();
                    while (nItem.frame.width > MAX_TITLE_WIDTH_PT && nItem.frame.textRange.characterAttributes.size > 12) {
                        nItem.frame.textRange.characterAttributes.size -= 1;
                    }
                }

                applied.push({
                    frame: nItem.frame,
                    idx: nIdx,
                    newLen: fullName.length,
                    placeholder: NAME_PLACEHOLDER,
                    origSize: nItem.origSize,
                    isStandalone: nItem.isStandalone
                });
            }
        }

        // 3. Belge numarasını yaz
        docNoFrame.contents = "Belge No: " + docNo;

        // 4. QR kodu yerleştir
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

        // 5. Dışa aktar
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

        // Sonraki kişi için QR'ı kaldır ve yapılan değişiklikleri tersten geri yükle
        if (placedQR) placedQR.remove();
        for (var r = applied.length - 1; r >= 0; r--) {
            var rec = applied[r];
            replaceRangeKeepStyle(rec.frame, rec.idx, rec.newLen, rec.placeholder);
            if (rec.isStandalone) {
                rec.frame.textRange.characterAttributes.size = rec.origSize;
            }
        }

        count++;
    }

    tsvFile.close();
    docNoFrame.contents = originalDocNo;
    app.redraw();

    alert("Tamamlandı! " + count + " sertifika dışa aktarıldı.");
})();
