import * as XLSX from "xlsx";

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

const date = (value: unknown) => value ? new Date(String(value)).toLocaleString("ru-RU") : "—";
const bikeLabel = (bike: Record<string, any> | undefined) => bike ? `${bike['model']} · №${bike['serial_number'] ?? '—'}` : "—";
const statusLabel: Record<string, string> = { pending: "В процессе", active: "Активна", overdue: "Просрочена", returned: "Возвращена", in_progress: "В работе", completed: "Готов", paid_out: "Выдан" };

export function customerWorkbook(data: CustomerExportData) {
  const c = data.customer;
  const rows: (string | number)[][] = [["КАРТОЧКА КЛИЕНТА — Veldos"], [c['full_name'] ?? "—"], ["Сформировано", date(new Date().toISOString())]];
  const fields = [
    ["Телефон", "phone"], ["Доп. телефон", "additional_phone"], ["Владелец доп. телефона", "additional_phone_owner"],
    ["Дата рождения", "birth_date"], ["Тип документа", "passport_type"], ["Серия и номер", "passport_series_number"],
    ["Кем выдан", "passport_issued_by"], ["Когда выдан", "passport_issued_date"], ["Регистрация", "registration_address"],
    ["Адрес проживания", "actual_address"], ["Источник клиента", "lead_source"], ["Канал связи", "contact_channel"],
    ["Логин", "contact_login"], ["Работа", "work_address"], ["Заметки", "notes"], ["Добавлен", "created_at"],
  ];
  for (const [label, key] of fields) if (label && key) rows.push([label, String(c[key] ?? "—")]);
  for (const phone of c['extra_phones'] ?? []) rows.push(["Доп. контакт", `${phone.phone ?? ''} ${phone.owner ?? ''}`.trim()]);
  rows.push([], ["ИСТОРИЯ"], ["Дата", "Событие", "Договор / ремонт", "Велосипед / описание", "Сумма, ₽", "Подробности"]);
  const numberFor = (id: string) => data.rentals.find((r) => r['id'] === id)?.['contract_number'] ?? "—";
  const events: { time: string; cells: (string | number)[] }[] = [];
  const add = (time: string, ...cells: (string | number)[]) => events.push({ time, cells: [date(time), ...cells] });
  for (const r of data.rentals) {
    add(r['start_date'], "Аренда", r['contract_number'] ?? "—", bikeLabel(r['bike']), Number(r['amount_paid']), `До: ${date(r['end_date'])}; ${statusLabel[r['status']] ?? r['status']}; залог: ${r['deposit']} ₽; оплата: ${r['payment_source'] ?? '—'}; АКБ: ${(r['document_overrides']?.bikeBatteryNumbers ?? []).join(', ')}; ${r['notes'] ?? ''}`);
    if (r['returned_at']) add(r['returned_at'], "Возврат", r['contract_number'] ?? "—", bikeLabel(r['bike']), Number(r['damage_charge']) + Number(r['other_charge']), `Залог возвращён: ${r['deposit_returned']} ₽`);
  }
  for (const e of data.extensions) add(e['created_at'], "Продление", numberFor(e['rental_id']), `${e['days']} дней`, Number(e['amount']), "");
  for (const s of data.swaps) add(s['created_at'], "Замена велосипеда", numberFor(s['rental_id']), `${bikeLabel(data.bikes.find((b) => b['id'] === s['from_bike_id']))} → ${bikeLabel(data.bikes.find((b) => b['id'] === s['to_bike_id']))}`, "", "");
  for (const r of data.repairs) {
    const total = r['total_override'] ?? Math.max(0, Number(r['parts_cost']) + Number(r['labor_cost']) - Number(r['discount']));
    add(r['created_at'], "Приём в ремонт", r['repair_number'] ?? "—", r['description'], Number(total), `${r['bike_label'] ?? ''}; ${statusLabel[r['status']] ?? r['status']}; ${r['is_debt'] ? 'Долг' : ''}; ${r['master_note'] ?? ''}`);
    if (r['completed_at']) add(r['completed_at'], "Ремонт готов", r['repair_number'] ?? "—", r['description'], "", "");
    if (r['paid_out_at']) add(r['paid_out_at'], "Выдача ремонта", r['repair_number'] ?? "—", r['description'], "", r['is_debt'] ? "В долг" : "");
    if (r['debt_paid_at']) add(r['debt_paid_at'], "Оплата долга", r['repair_number'] ?? "—", r['description'], Number(total), "");
  }
  events.sort((a, b) => a.time.localeCompare(b.time));
  rows.push(...events.map((e) => e.cells));
  if (!events.length) rows.push(["Нет записей"]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 23 }, { wch: 25 }, { wch: 22 }, { wch: 65 }, { wch: 15 }, { wch: 95 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Карточка клиента");
  return wb;
}

export function downloadCustomerWorkbook(data: CustomerExportData) {
  const bytes = XLSX.write(customerWorkbook(data), { bookType: "xlsx", type: "array" });
  const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Клиент_${String(data.customer['full_name'] ?? 'Карточка').replace(/[\\/:*?"<>|]/g, '_')}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}