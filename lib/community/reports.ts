import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { Database } from "./db";
import {
  stats,
  submissions,
  sessions,
  credits,
  media,
  type Stats,
} from "./queries";
import type { Key } from "./i18n";
import { markdownText } from "./markdown";
import { canIdentifyMaker } from "./policy";
export type Report = Awaited<ReturnType<typeof reportData>>;
export async function reportData(
  db: Database,
  internal: boolean,
  sessionId: string | null,
) {
  const allSessions = await sessions(db),
    selected = allSessions.filter((s) => !sessionId || s.id === sessionId);
  const publicWork = await submissions(
    null,
    sessionId ? { sessionId } : {},
    db,
  );
  const updates = await Promise.all(
    publicWork.map(async (s) => ({
      id: s.id,
      title: s.title,
      body: markdownText(s.body),
      project_title: s.project_title || "",
      session_id: s.session_id,
      people: (await credits(s.id, db))
        .filter((u) => canIdentifyMaker(u, null))
        .map((u) => u.name),
      photos: await media(s.id, db),
    })),
  );
  const counts = await stats(internal, sessionId, db);
  const publicCounts = await stats(false, sessionId, db);
  // Private work is represented by aggregates only, even in internal exports.
  const events = await Promise.all(
    selected.map(async (s) => ({
      id: s.id,
      number: s.number,
      title: s.title,
      date: s.date,
      description: s.description,
      attendance: s.attendance,
      registrations: s.registrations,
      stats: await stats(internal, s.id, db),
    })),
  );
  return { internal, counts, publicCounts, events, updates };
}
export async function renderReport(
  report: Report,
  c: Record<Key, string>,
  fontBytes: Uint8Array,
  loadPhoto?: (id: string) => Promise<Uint8Array>,
) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: true });
  doc.setTitle(
    `[crea] · ${report.events.length === 1 ? report.events[0].title : c.overallReport}`,
  );
  doc.setAuthor("[crea]");
  const black = rgb(0, 0, 0),
    blue = rgb(0, 0.28, 0.73),
    yellow = rgb(1, 0.84, 0),
    red = rgb(0.89, 0, 0.13);
  let page!: PDFPage,
    y = 0;
  const supported = new Set(font.getCharacterSet());
  const clean = (text: string) =>
    Array.from(text)
      .map((ch) =>
        ch === "\n" || supported.has(ch.codePointAt(0)!) ? ch : " ",
      )
      .join("");
  const newPage = () => {
    page = doc.addPage([595.28, 841.89]);
    y = 744;
    page.drawRectangle({
      x: 0,
      y: 785,
      width: 595.28,
      height: 57,
      color: black,
    });
    page.drawText("[crea]", {
      x: 40,
      y: 801,
      size: 24,
      font,
      color: rgb(1, 1, 1),
    });
    page.drawRectangle({ x: 475, y: 785, width: 120, height: 57, color: blue });
    page.drawRectangle({
      x: 475,
      y: 785,
      width: 40,
      height: 57,
      color: yellow,
    });
  };
  const ensure = (height: number) => {
    if (y - height < 55) newPage();
  };
  const line = (text: string, size = 11, color = black) => {
    ensure(size + 10);
    page.drawText(clean(text), { x: 40, y, size, font, color });
    y -= size + 10;
  };
  const paragraph = (text: string, size = 11) => {
    for (const raw of clean(text).split("\n")) {
      let current = "";
      // Character wrapping also handles long URLs and words without spaces.
      for (const char of Array.from(raw)) {
        if (font.widthOfTextAtSize(current + char, size) > 510) {
          line(current, size);
          current = "";
        }
        current += char;
      }
      line(current, size);
    }
  };
  const heading = (text: string) => {
    ensure(65);
    y -= 15;
    paragraph(text, 19);
  };
  const counters = (counts: Stats) => {
    const items: [[string, number], [string, number], [string, number]] = [
      [c.projectCount, counts.projects],
      [c.submissionCount, counts.submissions],
      [c.makerCount, counts.makers],
    ];
    ensure(100);
    for (let i = 0; i < items.length; i++) {
      const x = 40 + i * 173;
      page.drawRectangle({
        x,
        y: y - 75,
        width: 166,
        height: 85,
        color: i === 1 ? yellow : rgb(0.95, 0.95, 0.95),
        borderColor: black,
        borderWidth: 2,
      });
      page.drawText(String(items[i][1]), {
        x: x + 12,
        y: y - 23,
        size: 28,
        font,
        color: black,
      });
      page.drawText(clean(items[i][0]), {
        x: x + 12,
        y: y - 53,
        size: 10,
        font,
        color: black,
      });
    }
    y -= 100;
  };
  newPage();
  paragraph(
    report.events.length === 1
      ? `#${report.events[0].number} · ${report.events[0].title}`
      : c.overallReport,
    25,
  );
  paragraph(report.internal ? c.internalScope : c.publicScope, 12);
  counters(report.counts);
  if (report.internal) {
    paragraph(c.reportHint, 10);
    paragraph(
      `${c.published}: ${report.publicCounts.projects} ${c.projectCount.toLowerCase()} · ${report.publicCounts.submissions} ${c.submissionCount.toLowerCase()} · ${report.publicCounts.makers} ${c.makerCount.toLowerCase()}`,
      10,
    );
  }
  paragraph(`${c.sessionCount}: ${report.counts.sessions}`);
  paragraph(
    `${c.visits}: ${report.counts.attendance_sessions ? report.counts.attendance : c.unknown}`,
  );
  paragraph(
    `${c.attendanceCoverage}: ${report.counts.attendance_sessions} / ${report.counts.sessions}`,
  );
  paragraph(
    `${c.registrationCount}: ${report.counts.registration_sessions ? report.counts.registrations : c.unknown}`,
  );
  paragraph(
    `${c.registrationCoverage}: ${report.counts.registration_sessions} / ${report.counts.sessions}`,
  );
  paragraph(c.attendanceHint, 10);
  for (const event of report.events) {
    heading(`#${event.number} · ${event.title}`);
    line(event.date, 11, blue);
    paragraph(event.description);
    paragraph(
      `${c.attendance}: ${event.attendance ?? c.unknown} · ${c.registrations}: ${event.registrations ?? c.unknown}`,
    );
    paragraph(
      `${c.projectCount}: ${event.stats.projects} · ${c.submissionCount}: ${event.stats.submissions} · ${c.makerCount}: ${event.stats.makers}`,
    );
    const work = report.updates.filter((s) => s.session_id === event.id);
    if (!work.length) paragraph(c.noUpdates);
    for (const update of work) {
      heading(update.project_title);
      paragraph(update.title, 13);
      paragraph(update.body);
      if (update.people.length) paragraph(`${c.credited}: ${update.people.join(", ")}`, 10);
      if (loadPhoto)
        for (const photo of update.photos) {
          const bytes = await loadPhoto(photo.id),
            image = await doc.embedJpg(bytes);
          const scale = Math.min(510 / image.width, 240 / image.height, 1),
            width = image.width * scale,
            height = image.height * scale;
          ensure(height + 35);
          page.drawImage(image, { x: 40, y: y - height, width, height });
          y -= height + 16;
          paragraph(photo.alt, 9);
        }
    }
  }
  const pages = doc.getPages();
  pages.forEach((p, index) => {
    p.drawLine({
      start: { x: 40, y: 38 },
      end: { x: 555, y: 38 },
      thickness: 2,
      color: black,
    });
    p.drawText(
      clean(`${report.internal ? c.internal : c.public} · espaicrea.cat`),
      { x: 40, y: 22, font, size: 9, color: black },
    );
    p.drawText(`${index + 1} / ${pages.length}`, {
      x: 510,
      y: 22,
      font,
      size: 9,
      color: red,
    });
  });
  return doc.save();
}
