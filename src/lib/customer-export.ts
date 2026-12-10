import { paymentLabelOf } from "./finance";

export function canExportCustomer(roles: readonly string[]) {
  return roles.some((role) => ["owner", "boss", "manager"].includes(role));
}

export type CustomerExportData = {
  customer: Record<string, any>;
  rentals: Record<string, any>[];
  repairs: Record<string, any>[];
  extensions: Record<string, any>[];
  swaps: Record<string, any>[];
  bikes: Record<string, any>[];
};

const date = (value: unknown, withTime = true) => {
  if (!value) return "Не указано";
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return "Не указано";
  return withTime ? parsed.toLocaleString("ru-RU") : parsed.toLocaleDateString("ru-RU");
};
const text = (value: unknown) => value == null || value === "" ? "Не указано" : String(value);
const money = (value: unknown) => `${(Number(value) || 0).toLocaleString("ru-RU")} ₽`;
const bikeLabel = (bike: Record<string, any> | undefined) => bike ? `${bike['model'] ?? 'Велосипед'} №${bike['serial_number'] ?? '—'}` : "Велосипед не указан";
const statusLabel: Record<string, string> = { pending: "Оформляется", active: "Аренда действует", overdue: "Просрочен возврат", returned: "Велосипед возвращён", in_progress: "Ремонт в работе", completed: "Ремонт готов", paid_out: "Выдан клиенту" };
const payment = (source: string | null | undefined, splits: unknown) => paymentLabelOf(source, splits)?.replace(/transfer/g, "Перевод") ?? "Не указано";

export function customerCardData(data: CustomerExportData) {
  const c = data.customer;
  const fields = [
    ["Телефон", "phone"], ["Дополнительный телефон", "additional_phone"], ["Кому принадлежит дополнительный телефон", "additional_phone_owner"],
    ["Дата рождения", "birth_date"], ["Документ", "passport_type"], ["Серия и номер документа", "passport_series_number"],
    ["Кем выдан документ", "passport_issued_by"], ["Дата выдачи документа", "passport_issued_date"], ["Адрес регистрации", "registration_address"],
    ["Адрес проживания", "actual_address"], ["Откуда узнал о нас", "lead_source"], ["Способ связи", "contact_channel"],
    ["Имя пользователя для связи", "contact_login"], ["Место работы", "work_address"], ["Примечания", "notes"], ["Дата добавления клиента", "created_at"],
  ];
  const profile: string[][] = [["ФИО", text(c['full_name'])]];
  for (const [label, key] of fields) {
    if (!label || !key) continue;
    profile.push([label, ["birth_date", "passport_issued_date", "created_at"].includes(key) ? date(c[key], false) : text(c[key])]);
  }
  for (const phone of c['extra_phones'] ?? []) profile.push(["Дополнительный контакт", `${phone.phone ?? ''} ${phone.owner ?? ''}`.trim()]);
  const numberFor = (id: string) => data.rentals.find((r) => r['id'] === id)?.['contract_number'] ?? "без номера";
  const events: { time: string; event: string; reference: string; details: string[] }[] = [];
  const add = (time: string, event: string, reference: string, ...details: string[]) => events.push({ time, event, reference, details: details.filter(Boolean) });
  for (const r of data.rentals) {
    const ref = `Договор №${r['contract_number'] ?? 'не указан'}`;
    add(r['start_date'], "Взял велосипед в аренду", ref, bikeLabel(r['bike']), `Вернуть до: ${date(r['end_date'])}`, statusLabel[r['status']] ?? text(r['status']), `Оплачено по договору, включая продления: ${money(r['amount_paid'])}`, `Залог: ${money(r['deposit'])}`, `Способ оплаты: ${payment(r['payment_source'], r['payment_splits'])}`, `Аккумуляторы: ${(r['document_overrides']?.bikeBatteryNumbers ?? []).join(', ') || 'номера не указаны'}`, r['notes'] ? `Примечания: ${r['notes']}` : "");
    if (r['returned_at']) add(r['returned_at'], "Вернул велосипед", ref, bikeLabel(r['bike']), `Удержано за повреждения: ${money(r['damage_charge'])}`, `Другие начисления: ${money(r['other_charge'])}`, `Возвращён залог: ${money(r['deposit_returned'])}`);
  }
  for (const e of data.extensions) add(e['created_at'], "Продлил аренду", `Договор №${numberFor(e['rental_id'])}`, `Продление на ${e['days']} дн.`, `Оплачено за продление: ${money(e['amount'])}`);
  for (const s of data.swaps) add(s['created_at'], "Заменил велосипед", `Договор №${numberFor(s['rental_id'])}`, `Сдал: ${bikeLabel(data.bikes.find((b) => b['id'] === s['from_bike_id']))}`, `Получил: ${bikeLabel(data.bikes.find((b) => b['id'] === s['to_bike_id']))}`);
  for (const r of data.repairs) {
    const total = r['total_override'] ?? Math.max(0, (Number(r['parts_cost']) || 0) + (Number(r['labor_cost']) || 0) - (Number(r['discount']) || 0));
    const ref = `Ремонт №${r['repair_number'] ?? 'не указан'}`;
    add(r['created_at'], "Сдал в ремонт", ref, text(r['description']), r['bike_label'] ? `Велосипед: ${r['bike_label']}` : "", `Стоимость ремонта: ${money(total)}`, statusLabel[r['status']] ?? text(r['status']), r['is_debt'] ? "Есть неоплаченный долг" : "", r['master_note'] ? `Примечания мастера: ${r['master_note']}` : "");
    if (r['completed_at']) add(r['completed_at'], "Ремонт завершён", ref, text(r['description']));
    if (r['paid_out_at']) add(r['paid_out_at'], "Получил велосипед после ремонта", ref, text(r['description']), r['is_debt'] || r['debt_paid_at'] ? "Выдан с отсрочкой оплаты" : "");
    if (r['debt_paid_at']) add(r['debt_paid_at'], "Оплатил долг за ремонт", ref, `Оплачено: ${money(total)}`);
  }
  events.sort((a, b) => (Date.parse(a.time) || 0) - (Date.parse(b.time) || 0));
  return { profile, events };
}

export async function customerWordBlob(data: CustomerExportData): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, HeadingLevel, WidthType, ShadingType, BorderStyle, Footer, AlignmentType, PageNumber } = await import("docx");
  const card = customerCardData(data);
  const width = 10466; // A4 with 12.7 mm margins.
  const border = { style: BorderStyle.SINGLE, size: 4, color: "C8CDD2" };
  const table = (rows: string[][][], widths: number[], header: boolean) => new Table({
    width: { size: width, type: WidthType.DXA }, columnWidths: widths,
    rows: rows.map((row, index) => new TableRow({
      tableHeader: header && index === 0,
      children: row.map((lines, column) => new TableCell({
        width: { size: widths[column] ?? width, type: WidthType.DXA },
        borders: { top: border, bottom: border, left: border, right: border },
        shading: { fill: header && index === 0 ? "E9EEF2" : "FFFFFF", type: ShadingType.CLEAR },
        margins: { top: 90, bottom: 90, left: 110, right: 110 },
        children: lines.map((line) => new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: line, bold: header && index === 0 })] })),
      })),
    })),
  });
  const history = card.events.map((e) => [[date(e.time)], [e.event, e.reference], e.details.length ? e.details : ["—"]]);
  const doc = new Document({
    creator: "Veldos", title: `Карточка клиента — ${text(data.customer['full_name'])}`,
    styles: {
      default: { document: { run: { font: "Arial", size: 20 }, paragraph: { spacing: { after: 80 } } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: "Arial", size: 32, bold: true, color: "000000" }, paragraph: { spacing: { before: 160, after: 160 }, outlineLevel: 0 } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: "Arial", size: 24, bold: true, color: "000000" }, paragraph: { spacing: { before: 240, after: 120 }, outlineLevel: 1 } },
      ],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 720, bottom: 720, left: 720, right: 720 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun("Veldos · Страница "), new TextRun({ children: [PageNumber.CURRENT] })] })] }) },
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, text: "Карточка клиента" }),
        new Paragraph({ children: [new TextRun({ text: text(data.customer['full_name']), bold: true, size: 26 })] }),
        new Paragraph(`Veldos · Сформировано: ${date(new Date().toISOString())}`),
        new Paragraph({ heading: HeadingLevel.HEADING_2, text: "Сведения о клиенте" }),
        table(card.profile.map(([label, value]) => [[label ?? ""], [value ?? ""]]), [3200, 7266], false),
        new Paragraph({ heading: HeadingLevel.HEADING_2, text: "История аренды и ремонтов" }),
        table([[["Дата"], ["Что произошло"], ["Подробности"]], ...history.length ? history : [[["—"], ["История пока пуста"], ["Аренд и ремонтов не найдено"]]]], [1700, 2700, 6066], true),
      ],
    }],
  });
  return Packer.toBlob(doc);
}

export function downloadCustomerWord(blob: Blob, fullName: unknown) {
  const filename = `Карточка_клиента_${String(fullName ?? 'Без имени').replace(/[\\/:*?"<>|]/g, '_')}.docx`;
  const file = new File([blob], filename, { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    void navigator.share({ files: [file], title: "Карточка клиента" }).catch((error: unknown) => {
      if (!(error instanceof DOMException) || error.name !== "AbortError") downloadBlob();
    });
    return;
  }
  downloadBlob();
  function downloadBlob() {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
