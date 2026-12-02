import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import * as jspdfLib from 'jspdf';
import 'jspdf-autotable';

function createPdfDoc(options) {
  const Constructor = jspdfLib.jsPDF || jspdfLib.default?.jsPDF || jspdfLib.default || jsPDF;
  return new Constructor(options);
}

/**
 * Clean & Format Excel (.xlsx) Export
 * - Calculates auto-width for each column so no text is truncated.
 * - Standardizes headers and formats data cleanly.
 */
export const exportToExcel = (data, filename = 'Export', sheetName = 'Data') => {
  if (!data || !data.length) {
    alert('No data available to export.');
    return;
  }

  // Create worksheet from JSON
  const ws = XLSX.utils.json_to_sheet(data);

  // Auto-fit column widths based on maximum content length
  const keys = Object.keys(data[0] || {});
  const colWidths = keys.map((key) => {
    let maxLen = key.toString().length;
    for (let i = 0; i < data.length; i++) {
      const val = data[i][key];
      if (val !== undefined && val !== null) {
        const strVal = String(val);
        if (strVal.length > maxLen) {
          maxLen = Math.min(strVal.length, 50); // Cap at 50 chars for clean columns
        }
      }
    }
    return { wch: Math.max(maxLen + 3, 12) }; // Minimum 12 width, padding +3
  });

  ws['!cols'] = colWidths;

  // Create workbook and append sheet
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  // Download .xlsx
  XLSX.writeFile(wb, `${filename}.xlsx`);
};

/**
 * Copy Table Data to Clipboard as TSV (Tab Separated Values)
 * Pasteable directly into Microsoft Excel, Google Sheets, or Notepad.
 */
export const copyToClipboard = async (data, headers) => {
  if (!data || !data.length) {
    alert('No data available to copy.');
    return false;
  }
  try {
    const keys = Array.isArray(headers) && headers.length > 0 ? headers : Object.keys(data[0] || {});
    const headerRow = keys.join('\t');
    const rows = data.map(item => keys.map(k => (item[k] !== undefined && item[k] !== null ? String(item[k]).replace(/\t/g, ' ') : '')).join('\t'));
    const text = [headerRow, ...rows].join('\n');
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    console.error('Failed to copy to clipboard', e);
    return false;
  }
};

/**
 * Export to CSV with UTF-8 BOM
 * Ensures special characters, Urdu, and accents display properly in Microsoft Excel.
 */
export const exportToCSV = (data, filename = 'Export') => {
  if (!data || !data.length) {
    alert('No data available to export.');
    return;
  }
  const ws = XLSX.utils.json_to_sheet(data);
  const csv = XLSX.utils.sheet_to_csv(ws);
  // Prepend UTF-8 BOM (\uFEFF)
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
};

/**
 * Export to PDF with Stoofi ERP Header & Styling
 * Polymorphic: handles (data, headers, title, filename) or (data, filename, title)
 */
export const exportToPDF = (data, headersOrFilename, titleOrHeaders, maybeFilename) => {
  if (!data || !data.length) {
    alert('No data available to export.');
    return;
  }

  const COLLEGE_BRAND = {
    name: 'PAK ROYAL COLLEGE',
    address: 'Lal Puli Stop, Main Jaranwala Road, Sharaqpur Sharif, District Sheikhupura',
    contact: '03 111 444 810',
    email: 'info@pakroyalcollege.edu.pk',
    website: 'www.pakroyalcollege.edu.pk',
    logoPath: '/pak-royal-badge.png'
  };

  let headers = [];
  let title = `${COLLEGE_BRAND.name} - OFFICIAL REPORT`;
  let filename = 'PakRoyal_Report';

  if (Array.isArray(headersOrFilename)) {
    headers = headersOrFilename;
    title = typeof titleOrHeaders === 'string' ? titleOrHeaders : `${COLLEGE_BRAND.name} REPORT`;
    filename = maybeFilename || 'PakRoyal_Export';
  } else if (typeof headersOrFilename === 'string') {
    filename = headersOrFilename;
    title = typeof titleOrHeaders === 'string' ? titleOrHeaders : filename.replace(/_/g, ' ').toUpperCase();
    headers = Object.keys(data[0] || {});
  } else {
    headers = Object.keys(data[0] || {});
    title = `${COLLEGE_BRAND.name} REPORT`;
    filename = 'PakRoyal_Export';
  }

  if (!headers || headers.length === 0) {
    headers = Object.keys(data[0] || {});
  }

  const doc = createPdfDoc({
    orientation: headers.length > 6 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4'
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Pak Royal College Top Banner
  doc.setFillColor(16, 42, 92); // Deep Royal Navy
  doc.rect(0, 0, pageWidth, 22, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(COLLEGE_BRAND.name, 14, 10);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(219, 234, 254);
  doc.text(`${COLLEGE_BRAND.address} | Contact: ${COLLEGE_BRAND.contact} | ${COLLEGE_BRAND.website}`, 14, 16.5);

  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  const nowStr = new Date().toLocaleString();
  doc.text(`Printed on: ${nowStr}`, pageWidth - 14, 10, { align: 'right' });
  doc.text(`Total Records: ${data.length}`, pageWidth - 14, 16.5, { align: 'right' });

  // Document Title
  doc.setTextColor(24, 24, 27);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(title.toUpperCase(), 14, 31);

  // Table
  doc.autoTable({
    head: [headers],
    body: data.map(item => headers.map(header => (item[header] !== undefined && item[header] !== null ? String(item[header]) : '-'))),
    startY: 36,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [39, 39, 42],
      lineColor: [228, 228, 231],
      lineWidth: 0.1
    },
    headStyles: {
      fillColor: [24, 24, 27],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5
    },
    alternateRowStyles: {
      fillColor: [250, 250, 250]
    },
    margin: { left: 14, right: 14, bottom: 16 },
    didDrawPage: (hookData) => {
      doc.setDrawColor(212, 212, 216);
      doc.setLineWidth(0.2);
      doc.line(14, pageHeight - 11, pageWidth - 14, pageHeight - 11);
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Official Academic Document — ${COLLEGE_BRAND.name}, Sharaqpur Sharif | ${COLLEGE_BRAND.contact} | ${COLLEGE_BRAND.website}`,
        14,
        pageHeight - 6.5
      );
      doc.text(`Page ${hookData.pageNumber}`, pageWidth - 14, pageHeight - 6.5, { align: 'right' });
    }
  });

  doc.save(`${filename}.pdf`);
};

/**
 * Print Utility with Pak Royal College Official Letterhead & Footer
 * Polymorphic: handles printData(title, data) or printData(data, headers, title)
 */
export const printData = (arg1, arg2, arg3) => {
  let data = [];
  let headers = [];
  let title = 'PAK ROYAL COLLEGE - OFFICIAL REPORT';

  if (Array.isArray(arg1)) {
    data = arg1;
    headers = Array.isArray(arg2) ? arg2 : Object.keys(data[0] || {});
    title = typeof arg3 === 'string' ? arg3 : 'PAK ROYAL COLLEGE - OFFICIAL REPORT';
  } else if (typeof arg1 === 'string' && Array.isArray(arg2)) {
    title = arg1;
    data = arg2;
    headers = Array.isArray(arg3) ? arg3 : Object.keys(data[0] || {});
  } else {
    data = Array.isArray(arg2) ? arg2 : [];
    headers = Object.keys(data[0] || {});
    title = typeof arg1 === 'string' ? arg1 : 'PAK ROYAL COLLEGE - OFFICIAL REPORT';
  }

  if (!data || !data.length) {
    alert('No data available to print.');
    return;
  }

  const printWindow = window.open('', '_blank', 'height=700,width=950');
  if (!printWindow) {
    alert('Pop-up blocked. Please allow pop-ups for this site to print.');
    return;
  }

  const dateStr = new Date().toLocaleString();
  const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const hasRollCol = headers.includes('Roll No');
  const hasAdmCol = headers.includes('Admission No');
  const combineRollAdm = hasRollCol && hasAdmCol;

  const displayHeaders = combineRollAdm
    ? headers.filter(h => h !== 'Admission No')
    : headers;

  const safeVal = (val) => (val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : '-');

  const tableHtml = `
    <table class="report-table">
      <thead>
        <tr>
          <th style="width: 38px; text-align: center;">#</th>
          ${displayHeaders
            .map(h => (combineRollAdm && h === 'Roll No' ? '<th>Roll No / Adm No</th>' : `<th>${h}</th>`))
            .join('')}
        </tr>
      </thead>
      <tbody>
        ${data.map((item, idx) => `
          <tr>
            <td style="text-align: center; color: #71717a; font-weight: bold;">${idx + 1}</td>
            ${displayHeaders
              .map(h => {
                if (combineRollAdm && h === 'Roll No') {
                  return `<td>
                    <div style="font-weight: 700; color: #09090b; font-family: monospace;">${safeVal(item['Roll No'])}</div>
                    <div style="font-size: 9.5px; color: #52525b; font-family: monospace; margin-top: 2px;">Adm: ${safeVal(item['Admission No'])}</div>
                  </td>`;
                }
                return `<td>${safeVal(item[h])}</td>`;
              })
              .join('')}
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${title} - Pak Royal College</title>
        <style>
          @page {
            size: A4;
            margin: 12mm 15mm;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #09090b;
            background: #ffffff;
            margin: 0;
            padding: 20px 24px;
            font-size: 11px;
          }
          .header-banner {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 16px;
            border-bottom: 2.5px solid #084A86;
            padding-bottom: 12px;
            margin-bottom: 16px;
          }
          .brand-wrap {
            display: flex;
            align-items: center;
            gap: 12px;
          }
          .brand-logo {
            width: 52px;
            height: 52px;
            object-fit: contain;
            border-radius: 50%;
            border: 1.5px solid #dbeafe;
            padding: 2px;
            background: #ffffff;
            flex-shrink: 0;
          }
          .brand-title {
            font-size: 19px;
            font-weight: 900;
            letter-spacing: -0.3px;
            margin: 0;
            text-transform: uppercase;
            color: #084A86;
          }
          .brand-subtitle {
            font-size: 10px;
            color: #3f3f46;
            margin: 2px 0 0 0;
            font-weight: 500;
          }
          .brand-contact {
            font-size: 9.5px;
            color: #52525b;
            margin: 2px 0 0 0;
            font-weight: 600;
          }
          .meta-info {
            text-align: right;
            font-size: 10px;
            color: #52525b;
            flex-shrink: 0;
          }
          .meta-info strong {
            color: #09090b;
          }
          .report-heading {
            font-size: 14px;
            font-weight: 800;
            margin-bottom: 12px;
            text-transform: uppercase;
            color: #09090b;
            letter-spacing: 0.2px;
          }
          .report-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 10.5px;
          }
          .report-table th {
            background-color: #18181b;
            color: #ffffff;
            font-weight: 600;
            text-align: left;
            padding: 8px 10px;
            border: 1px solid #18181b;
            text-transform: uppercase;
            font-size: 9.5px;
            letter-spacing: 0.5px;
          }
          .report-table td {
            padding: 7px 10px;
            border: 1px solid #e4e4e7;
            vertical-align: middle;
          }
          .report-table tr:nth-child(even) {
            background-color: #fafafa;
          }
          .footer-note {
            margin-top: 22px;
            border-top: 2px solid #084A86;
            padding-top: 10px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
            font-size: 9.5px;
            color: #52525b;
          }
          .footer-note strong {
            color: #084A86;
          }
        </style>
      </head>
      <body>
        <div class="header-banner">
          <div class="brand-wrap">
            ${origin ? `<img src="${origin}/pak-royal-badge.png" alt="Pak Royal College" class="brand-logo" onerror="this.style.display='none'" />` : ''}
            <div>
              <h1 class="brand-title">PAK ROYAL COLLEGE</h1>
              <p class="brand-subtitle">Lal Puli Stop, Main Jaranwala Road, Sharaqpur Sharif, District Sheikhupura</p>
              <p class="brand-contact">Contact: 03 111 444 810 &bull; Email: info@pakroyalcollege.edu.pk &bull; www.pakroyalcollege.edu.pk</p>
            </div>
          </div>
          <div class="meta-info">
            <div>Printed on: <strong>${dateStr}</strong></div>
            <div>Total Records: <strong>${data.length}</strong></div>
          </div>
        </div>

        <div class="report-heading">${title}</div>

        ${tableHtml}

        <div class="footer-note">
          <span><strong>Pak Royal College</strong> &mdash; Official Institutional &amp; Student Record</span>
          <span>Ph: 03 111 444 810 &bull; www.pakroyalcollege.edu.pk &bull; &copy; ${new Date().getFullYear()} Pak Royal College</span>
        </div>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();

  // Trigger print after resources load
  setTimeout(() => {
    printWindow.print();
  }, 400);
};
