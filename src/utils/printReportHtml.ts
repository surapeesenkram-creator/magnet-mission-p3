import { MissionId, StudentPlayRecord } from '../types/game';
import { formatThaiDateTime, getLocalDateKey } from './gameStorage';

export interface ClassReportSummary {
  count: number;
  maxScore: number;
  minScore: number;
  avgScore: number;
  avgAccuracy: number | null;
  accuracyCount: number;
  stage1Accuracy: number | null;
  stage2Accuracy: number | null;
  excellentCount: number;
  passCount: number;
  improveCount: number;
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getMasteryLabel(accuracy: number): string {
  if (accuracy >= 80) return 'ดีเยี่ยม (ผ่านเกณฑ์ระดับสูง)';
  if (accuracy >= 60) return 'ผ่านเกณฑ์ (ระดับดี)';
  return 'ควรเสริมเพิ่มเติม';
}

export function buildPrintableA4Html(params: {
  records: StudentPlayRecord[];
  summary: ClassReportSummary;
  reportGeneratedText: string;
}): string {
  const { records, summary, reportGeneratedText } = params;

  const rowsHtml = records
    .map((rec, idx) => {
      const stageCells = ([1, 2, 3, 4] as MissionId[])
        .map((sid) => {
          const det = rec.stageDetails[sid];
          if (det && det.passed) {
            const scoreLabel = det.score !== null ? `${det.score}` : `★ ${det.stars}/3`;
            return `<td class="center">
              <div class="stage-score">${escapeHtml(scoreLabel)}</div>
              <div class="stage-pass">ผ่าน</div>
            </td>`;
          }
          return `<td class="center muted">ยังไม่ผ่าน</td>`;
        })
        .join('');

      const correctWrong =
        rec.totalQuestions > 0 && rec.totalCorrect !== null && rec.totalWrong !== null
          ? `<span class="ok">${rec.totalCorrect}</span> / <span class="err">${rec.totalWrong}</span>`
          : `<span class="muted">-</span>`;

      const accuracyText =
        rec.accuracyPercent !== null ? `${rec.accuracyPercent.toFixed(1)}%` : '-';

      return `<tr>
        <td class="center num">${idx + 1}</td>
        <td class="name">${escapeHtml(rec.studentName)}</td>
        <td class="date">${escapeHtml(formatThaiDateTime(rec.playedAt))}</td>
        <td class="right num bold blue">${escapeHtml(rec.totalScore.toLocaleString())}</td>
        ${stageCells}
        <td class="center num">${correctWrong}</td>
        <td class="right num bold">${escapeHtml(accuracyText)}</td>
        <td class="right num amber">${rec.totalStars}/12</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>รายงานผลการเรียนรู้ เรื่อง แรงแม่เหล็กและสารแม่เหล็ก ชั้น ป.3</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Kanit:wght@500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: "IBM Plex Sans Thai", "Sarabun", "Tahoma", sans-serif;
      color: #0f172a;
      background: #e2e8f0;
      font-size: 12px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 10;
      background: #0f172a;
      color: #ffffff;
      padding: 10px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .toolbar-btn {
      background: #2563eb;
      color: #ffffff;
      border: 0;
      border-radius: 6px;
      padding: 8px 14px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .sheet {
      width: 210mm;
      min-height: 297mm;
      margin: 16px auto;
      padding: 12mm;
      background: #ffffff;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.16);
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      border-bottom: 2px solid #1e293b;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .kicker { font-size: 11px; color: #475569; font-weight: 500; }
    h1 {
      font-family: "Kanit", "IBM Plex Sans Thai", sans-serif;
      font-size: 18px;
      margin: 4px 0;
      color: #020617;
    }
    .sub { font-size: 11.5px; color: #334155; }
    .meta { text-align: right; font-size: 11px; color: #334155; white-space: nowrap; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
      margin-bottom: 12px;
      break-inside: avoid;
    }
    .kpi-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .kpi-label { font-size: 10.5px; color: #475569; }
    .kpi-value { font-size: 17px; font-weight: 700; margin: 2px 0; color: #020617; }
    .kpi-unit { font-size: 10px; color: #64748b; }
    .section-title {
      font-family: "Kanit", "IBM Plex Sans Thai", sans-serif;
      font-size: 13.5px;
      font-weight: 600;
      margin: 0 0 6px;
      color: #020617;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-size: 10.5px;
    }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 5px 6px;
      vertical-align: middle;
    }
    th {
      background: #f1f5f9;
      color: #1e293b;
      font-weight: 600;
      text-align: center;
    }
    .center { text-align: center; }
    .right { text-align: right; }
    .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
    .bold { font-weight: 700; }
    .blue { color: #1d4ed8; }
    .ok { color: #047857; font-weight: 600; }
    .err { color: #dc2626; font-weight: 600; }
    .amber { color: #b45309; font-weight: 600; }
    .muted { color: #94a3b8; font-size: 10px; }
    .name { font-weight: 600; min-width: 85px; }
    .date { font-size: 9.5px; color: #475569; min-width: 78px; }
    .stage-score { font-weight: 600; color: #0f172a; }
    .stage-pass { font-size: 9.5px; color: #047857; font-weight: 600; }
    .indicator-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 12px;
      margin-bottom: 16px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .indicator-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-top: 8px;
    }
    .indicator-card {
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      border-radius: 5px;
      padding: 8px;
      font-size: 11px;
    }
    .signature-section {
      border-top: 1px solid #cbd5e1;
      padding-top: 14px;
      margin-top: 16px;
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      gap: 20px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .note-line {
      border-bottom: 1px dotted #94a3b8;
      height: 22px;
    }
    .sign-box {
      text-align: center;
      font-size: 11.5px;
      line-height: 2.1;
      padding-top: 8px;
    }
    @media print {
      body { background: #ffffff; }
      .toolbar { display: none !important; }
      .sheet {
        width: 100%;
        min-height: 0;
        margin: 0;
        padding: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div>รายงานผลการเรียนรู้ เรื่อง แรงแม่เหล็กและสารแม่เหล็ก ชั้น ป.3 (ขนาด A4 แนวตั้ง)</div>
    <button class="toolbar-btn" onclick="window.print()">พิมพ์รายงาน A4 / บันทึกเป็น PDF</button>
  </div>
  <div class="sheet">
    <header class="header">
      <div>
        <div class="kicker">แบบรายงานสรุปผลการจัดการเรียนรู้วิทยาศาสตร์ · กลุ่มสาระการเรียนรู้วิทยาศาสตร์และเทคโนโลยี</div>
        <h1>รายงานผลการเรียนรู้ เรื่อง แรงแม่เหล็กและสารแม่เหล็ก ชั้น ป.3</h1>
        <div class="sub">สื่อเกมการเรียนรู้ 3 มิติ "ภารกิจพิชิตโลกแม่เหล็ก" · ระดับชั้นประถมศึกษาปีที่ 3 · ตัวชี้วัด ว 2.2 ป.3/3</div>
      </div>
      <div class="meta">
        <div>วันที่ออกรายงาน: ${escapeHtml(reportGeneratedText)}</div>
        <div>จำนวนผู้เรียนที่บันทึกผล: ${summary.count} รายการ</div>
      </div>
    </header>

    <section class="kpi-grid">
      <div class="kpi-box">
        <div class="kpi-label">จำนวนผู้เรียน</div>
        <div class="kpi-value">${summary.count}</div>
        <div class="kpi-unit">รายการ</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">คะแนนสูงสุด</div>
        <div class="kpi-value" style="color:#047857">${escapeHtml(summary.maxScore.toLocaleString())}</div>
        <div class="kpi-unit">คะแนน</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">คะแนนต่ำสุด</div>
        <div class="kpi-value" style="color:#b45309">${escapeHtml(summary.minScore.toLocaleString())}</div>
        <div class="kpi-unit">คะแนน</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">คะแนนเฉลี่ยของชั้นเรียน</div>
        <div class="kpi-value" style="color:#1d4ed8">${escapeHtml(summary.avgScore.toLocaleString())}</div>
        <div class="kpi-unit">คะแนน</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">ร้อยละตอบถูกเฉลี่ย</div>
        <div class="kpi-value">${summary.avgAccuracy !== null ? `${summary.avgAccuracy.toFixed(1)}%` : '-'}</div>
        <div class="kpi-unit">${summary.accuracyCount > 0 ? 'จากแบบทดสอบจริง' : 'ชุดข้อมูลเดิม'}</div>
      </div>
    </section>

    <section>
      <h2 class="section-title">ตารางคะแนนรายบุคคล (เรียงลำดับคะแนนจากมากไปน้อย)</h2>
      <table>
        <thead>
          <tr>
            <th>อันดับ</th>
            <th>ชื่อนักเรียน</th>
            <th>วันที่และเวลาที่เล่น</th>
            <th>คะแนนรวม</th>
            <th>ด่าน 1</th>
            <th>ด่าน 2</th>
            <th>ด่าน 3</th>
            <th>ด่าน 4</th>
            <th>ถูก / ผิด</th>
            <th>ร้อยละ</th>
            <th>ดาว</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </section>

    <section class="indicator-box">
      <h2 class="section-title">สรุปผลการเรียนรู้ตามตัวชี้วัด ว 2.2 ป.3/3</h2>
      <div class="sub">จำแนกวัตถุโดยใช้การดึงดูดกับแม่เหล็กเป็นเกณฑ์ และระบุขั้วแม่เหล็กพร้อมพยากรณ์แรงระหว่างขั้วแม่เหล็กจากหลักฐานเชิงประจักษ์</div>
      <div class="indicator-grid">
        <div class="indicator-card">
          <div class="kpi-label">ด้านที่ 1: สารแม่เหล็ก (ด่านที่ 1)</div>
          <div style="font-size:15px;font-weight:700;margin:4px 0;">${summary.stage1Accuracy !== null ? `${summary.stage1Accuracy.toFixed(1)}%` : '-'}</div>
          <div>${summary.stage1Accuracy !== null ? getMasteryLabel(summary.stage1Accuracy) : 'รอข้อมูลรายข้อ'}</div>
        </div>
        <div class="indicator-card">
          <div class="kpi-label">ด้านที่ 2: ขั้วแม่เหล็ก (ด่านที่ 2)</div>
          <div style="font-size:15px;font-weight:700;margin:4px 0;">${summary.stage2Accuracy !== null ? `${summary.stage2Accuracy.toFixed(1)}%` : '-'}</div>
          <div>${summary.stage2Accuracy !== null ? getMasteryLabel(summary.stage2Accuracy) : 'รอข้อมูลรายข้อ'}</div>
        </div>
        <div class="indicator-card">
          <div class="kpi-label">สรุประดับคุณภาพผู้เรียน</div>
          <div>ดีเยี่ยม (&ge;80%): <strong>${summary.excellentCount} คน</strong></div>
          <div>ผ่านเกณฑ์ (60–79%): <strong>${summary.passCount} คน</strong></div>
          <div>ควรเสริมเพิ่มเติม (&lt;60%): <strong>${summary.improveCount} คน</strong></div>
        </div>
      </div>
    </section>

    <section class="signature-section">
      <div>
        <div style="font-weight:600;margin-bottom:4px;">ข้อเสนอแนะ / บันทึกเพิ่มเติมของครูผู้สอน</div>
        <div class="note-line"></div>
        <div class="note-line"></div>
        <div class="note-line"></div>
      </div>
      <div class="sign-box">
        <div>ลงชื่อ .................................................... ครูผู้สอน</div>
        <div>( .................................................... )</div>
        <div>ตำแหน่ง ....................................................</div>
        <div>วันที่ ............ / ........................ / ................</div>
      </div>
    </section>
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        try { window.print(); } catch (e) {}
      }, 350);
    });
  </script>
</body>
</html>`;
}

export function downloadPrintableA4Html(params: {
  records: StudentPlayRecord[];
  summary: ClassReportSummary;
  reportGeneratedText: string;
}): void {
  const html = buildPrintableA4Html(params);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `รายงานผลการเรียนรู้-โลกแม่เหล็ก-ป3-${getLocalDateKey()}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
