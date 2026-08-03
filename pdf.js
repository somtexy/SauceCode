/* ==========================================================================
   SauceCode — pdf.js
   Exports AI responses / generated code / explanations as PDF files.
   Uses jsPDF, loaded from a CDN <script> tag in each HTML page.
   ========================================================================== */

const SaucePDF = (() => {
  function exportText(title, content) {
    if (typeof window.jspdf === "undefined") {
      alert("PDF library did not load. Check your internet connection and try again.");
      return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "pt", format: "a4" });

    const marginX = 48;
    let cursorY = 56;
    const pageHeight = doc.internal.pageSize.getHeight();
    const pageWidth = doc.internal.pageSize.getWidth();
    const maxWidth = pageWidth - marginX * 2;

    // Header
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(20, 20, 20);
    doc.text("SauceCode", marginX, cursorY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(140, 140, 140);
    doc.text(new Date().toLocaleString(), pageWidth - marginX, cursorY, { align: "right" });

    cursorY += 22;
    doc.setDrawColor(230, 230, 230);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    cursorY += 26;

    // Title
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(20, 20, 20);
    const titleLines = doc.splitTextToSize(title || "Saved response", maxWidth);
    titleLines.forEach((line) => {
      checkPageBreak();
      doc.text(line, marginX, cursorY);
      cursorY += 18;
    });
    cursorY += 6;

    // Body (monospace-ish rendering so code stays readable)
    doc.setFont("courier", "normal");
    doc.setFontSize(10);
    doc.setTextColor(40, 40, 40);

    const paragraphs = String(content || "").split("\n");
    paragraphs.forEach((para) => {
      const lines = doc.splitTextToSize(para === "" ? " " : para, maxWidth);
      lines.forEach((line) => {
        checkPageBreak();
        doc.text(line, marginX, cursorY);
        cursorY += 14;
      });
    });

    function checkPageBreak() {
      if (cursorY > pageHeight - 56) {
        doc.addPage();
        cursorY = 56;
      }
    }

    const safeName = (title || "saucecode-export").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60);
    doc.save(`${safeName || "saucecode-export"}.pdf`);
  }

  return { exportText };
})();