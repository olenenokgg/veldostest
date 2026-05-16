// Генерация PDF: договор аренды + акт приёма-передачи (русский язык)
import pdfMake from "pdfmake/build/pdfmake";
import pdfFonts from "pdfmake/build/vfs_fonts";

// pdfmake 0.3.x: vfs_fonts экспортирует объект со шрифтами;
// регистрировать его нужно через addVirtualFileSystem (а не присваиванием .vfs).
let fontsRegistered = false;
function ensureFonts() {
  if (fontsRegistered) return;
  const vfs =
    (pdfFonts as any)?.pdfMake?.vfs ??
    (pdfFonts as any)?.vfs ??
    (pdfFonts as any)?.default?.vfs ??
    (pdfFonts as any)?.default ??
    (pdfFonts as any);
  const pm: any = pdfMake as any;
  if (typeof pm.addVirtualFileSystem === "function") {
    pm.addVirtualFileSystem(vfs);
  } else {
    pm.vfs = vfs;
  }
  pm.fonts = {
    Roboto: {
      normal: "Roboto-Regular.ttf",
      bold: "Roboto-Medium.ttf",
      italics: "Roboto-Italic.ttf",
      bolditalics: "Roboto-MediumItalic.ttf",
    },
  };
  fontsRegistered = true;
}

export type ContractData = {
  contractNumber: string;
  date: Date;
  city?: string;
  customer: {
    full_name: string;
    birth_date?: string | null;
    passport_series_number?: string | null;
    passport_issued_by?: string | null;
    passport_issued_date?: string | null;
    registration_address?: string | null;
    actual_address?: string | null;
    phone?: string | null;
    additional_phone?: string | null;
  };
  bike: {
    model: string;
    serial_number?: string | null;
    frame_number?: string | null;
    motor_number?: string | null;
    color?: string | null;
    estimated_value?: number | null;
    battery_count?: number | null;
  };
  periodDays: number;
  startDate: Date;
  endDate: Date;
  amount: number;
  deposit: number;
};

const fmtDateRu = (d: Date | string | null | undefined) => {
  if (!d) return "—";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (isNaN(dt.getTime())) return "—";
  return dt.toLocaleDateString("ru-RU", { day: "2-digit", month: "long", year: "numeric" });
};

const fmtDateTimeRu = (d: Date) =>
  `${d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })} ${d.toLocaleDateString("ru-RU")}`;

const moneyWords = (n: number) =>
  `${n.toLocaleString("ru-RU")} рублей 00 копеек`;

function buildContractDoc(d: ContractData): any {
  const customerDescriptor = [
    d.customer.full_name,
    d.customer.birth_date ? `${fmtDateRu(d.customer.birth_date)} г.р.` : null,
    d.customer.passport_series_number ? `паспорт РФ ${d.customer.passport_series_number}` : null,
    d.customer.passport_issued_by
      ? `выдан ${d.customer.passport_issued_by}${d.customer.passport_issued_date ? ` ${fmtDateRu(d.customer.passport_issued_date)} г.` : ""}`
      : null,
    d.customer.registration_address ? `зарегистрированный(-ая) по адресу: ${d.customer.registration_address}` : null,
  ].filter(Boolean).join(", ");

  const bikeRows = [
    ["Марка, модель", d.bike.model || "—"],
    ["№ электровелосипеда", d.bike.serial_number || "—"],
    ["Рама", d.bike.frame_number || "—"],
    ["Мотор", d.bike.motor_number || "—"],
    ["Цвет", d.bike.color || "—"],
    ["Оценочная стоимость", d.bike.estimated_value ? `${Number(d.bike.estimated_value).toLocaleString("ru-RU")} рублей` : "—"],
    ["АКБ", d.bike.battery_count ? `${d.bike.battery_count} шт.` : "—"],
  ];

  const phones = [d.customer.phone, d.customer.additional_phone].filter(Boolean).join(", ") || "—";
  const addresses: string[] = [];
  if (d.customer.registration_address) addresses.push(`Адрес: ${d.customer.registration_address}`);
  if (d.customer.actual_address) addresses.push(`Фактический адрес проживания: ${d.customer.actual_address}`);

  return {
    pageSize: "A4",
    pageMargins: [40, 40, 40, 40],
    defaultStyle: { font: "Roboto", fontSize: 9, lineHeight: 1.25 },
    content: [
      { text: `Договор аренды электрического велосипеда № ${d.contractNumber || "—"}`, bold: true, fontSize: 12, alignment: "center", margin: [0, 0, 0, 10] },
      {
        columns: [
          { text: `г. ${d.city || "Москва"}`, alignment: "left" },
          { text: fmtDateRu(d.date), alignment: "right" },
        ],
        margin: [0, 0, 0, 10],
      },
      {
        text: [
          "Индивидуальный предприниматель Гурьева Виктория Сергеевна, именуемая в дальнейшем «Арендодатель» с одной стороны и ",
          { text: customerDescriptor || d.customer.full_name, bold: true },
          ", именуемый(-ая) в дальнейшем «Арендатор», с другой стороны, совместно именуемые в дальнейшем «Стороны», заключили настоящий договор аренды электрического Велосипеда (далее — Договор) о нижеследующем:",
        ],
        margin: [0, 0, 0, 8],
      },

      { text: "1. Предмет Договора", bold: true, margin: [0, 6, 0, 4] },
      { text: "1.1. По настоящему Договору Арендодатель передаёт, а Арендатор принимает во временное владение и пользование следующий электрический велосипед (далее — Велосипед):" },
      {
        table: {
          widths: ["35%", "65%"],
          body: bikeRows.map(([k, v]) => [
            { text: k, bold: true },
            { text: String(v) },
          ]),
        },
        margin: [0, 6, 0, 6],
      },
      { text: "1.2. Велосипед арендуется Арендатором для личных поездок. Территория поездок определяется административно-территориальными границами города Москвы и Московской области." },

      { text: "2. Порядок передачи и возврата Велосипеда", bold: true, margin: [0, 6, 0, 4] },
      { text: "2.1. Велосипед передаётся Арендодателем и принимается Арендатором в день заключения Договора после полной оплаты Арендатором стоимости арендной платы. В подтверждение факта приёма-передачи Велосипеда Стороны составляют Акт приёма-передачи." },
      { text: "2.2. Риск случайной гибели или случайного повреждения Велосипеда переходит к Арендатору с момента подписания Сторонами Акта приёма-передачи до подписания Сторонами Акта возврата." },
      { text: "2.3. Велосипед должен быть возвращён Арендодателю по окончании срока аренды в технически исправном состоянии, в соответствующей комплектации и иметь чистый внешний вид. В подтверждение факта приёма-передачи Велосипеда Стороны составляют Акт возврата." },
      { text: "2.4. Передача и возврат Велосипеда осуществляются в месте аренды." },

      { text: "3. Срок аренды", bold: true, margin: [0, 6, 0, 4] },
      { text: `3.1. Срок аренды Велосипеда составляет ${d.periodDays} календарных дней с ${fmtDateTimeRu(d.startDate)} г. до ${fmtDateTimeRu(d.endDate)} г.` },
      { text: "3.2. В случае, если не позднее 24 (двадцати четырёх) часов до истечения срока аренды Арендатор уведомит Арендодателя о желании продлить Договор и произведёт оплату полной стоимости арендной платы, с согласия Арендодателя Договор считается продлённым на тот же срок и на тех же условиях." },

      { text: "4. Арендная плата и порядок расчётов", bold: true, margin: [0, 6, 0, 4] },
      { text: `4.1. Стоимость арендной платы Велосипеда составляет ${moneyWords(d.amount)}. Обеспечительный платёж (залог) — ${moneyWords(d.deposit)}.` },
      { text: "4.2. Арендатор вносит предоплату в размере 100% в день заключения Договора до передачи Велосипеда." },
      { text: "4.3. Обеспечительный платёж возвращается Арендатору в течение 2 (двух) календарных дней с момента возврата Велосипеда. В случае возникновения со стороны Арендатора денежных обязательств сумма обеспечительного платежа засчитывается в счёт исполнения соответствующего обязательства." },

      { text: "5. Правила пользования Велосипедом", bold: true, margin: [0, 6, 0, 4] },
      { text: "5.1. Арендатор несёт полную ответственность за безопасную эксплуатацию Велосипеда и подтверждает, что знаком с правилами пользования и правилами безопасности." },
      { text: "5.2. Арендатор обязан использовать Велосипед в соответствии с требованиями ПДД, со скоростью, не превышающей установленных ограничений." },
      { text: "5.3. Арендатор обязуется бережно использовать Велосипед, обеспечивать его сохранность, не передавать в субаренду, не осуществлять самостоятельный ремонт." },
      { text: "5.4. Запрещено: передача Велосипеда несовершеннолетним; использование в состоянии алкогольного/наркотического опьянения; перевозка более одного человека; использование для гонок и трюков; нагружать Велосипед свыше 130 кг." },

      { text: "6. Ответственность Сторон", bold: true, margin: [0, 6, 0, 4] },
      { text: "6.1. В случае неисполнения или ненадлежащего исполнения обязательств Стороны несут ответственность в соответствии с законодательством РФ." },
      { text: "6.2. В случае нарушения сроков оплаты Арендатор выплачивает неустойку в размере 10% от суммы просроченного платежа." },
      { text: "6.3. В случае нарушения срока возврата Велосипеда Арендатор выплачивает штраф 1 500 рублей за каждый день просрочки и неустойку 10% от суммы неоплаченной арендной платы за каждый день просрочки." },
      { text: `6.7. В случае утраты (гибели) Велосипеда Арендатор возмещает Арендодателю ущерб в размере оценочной стоимости Велосипеда: ${d.bike.estimated_value ? `${Number(d.bike.estimated_value).toLocaleString("ru-RU")} рублей` : "указанной в п. 1.1"}.` },

      { text: "7. Разрешение споров", bold: true, margin: [0, 6, 0, 4] },
      { text: "7.1. Стороны обязаны урегулировать разногласия путём переговоров. При недостижении согласия споры разрешаются в судах по месту нахождения Арендодателя." },

      { text: "8. Заключительные положения", bold: true, margin: [0, 6, 0, 4] },
      { text: "8.1. Настоящий Договор вступает в силу с момента его подписания обеими Сторонами и действует до полного исполнения обязательств." },

      { text: "9. Адреса, реквизиты и подписи Сторон", bold: true, margin: [0, 10, 0, 4] },
      {
        table: {
          widths: ["50%", "50%"],
          body: [
            [
              { text: "Арендодатель", bold: true },
              { text: "Арендатор", bold: true },
            ],
            [
              {
                stack: [
                  { text: "ИП Гурьева В.С.", bold: true },
                  { text: "Адрес: г. Москва, ул. Татьяны Макаровой, д. 10" },
                  { text: "Тел.: 8-915-189-53-33" },
                  { text: "Эл. почта: VELDOS21@yandex.ru" },
                ],
              },
              {
                stack: [
                  { text: d.customer.full_name, bold: true },
                  d.customer.passport_series_number
                    ? { text: `Паспорт: ${d.customer.passport_series_number}${d.customer.passport_issued_by ? `, выдан ${d.customer.passport_issued_by}` : ""}${d.customer.passport_issued_date ? ` ${fmtDateRu(d.customer.passport_issued_date)} г.` : ""}` }
                    : { text: "" },
                  ...addresses.map((a) => ({ text: a })),
                  { text: `Тел.: ${phones}` },
                ],
              },
            ],
            [
              { text: "_________________ / Гурьева В.С.", margin: [0, 20, 0, 0] },
              { text: `_________________ / ${shortName(d.customer.full_name)}`, margin: [0, 20, 0, 0] },
            ],
          ],
        },
      },
    ],
  };
}

function shortName(fn: string) {
  const parts = (fn || "").trim().split(/\s+/);
  if (parts.length >= 3) return `${parts[0]} ${parts[1][0]}.${parts[2][0]}.`;
  if (parts.length === 2) return `${parts[0]} ${parts[1][0]}.`;
  return fn;
}

function buildHandoverDoc(d: ContractData): any {
  const bikeRows = [
    ["Марка, модель", d.bike.model || "—"],
    ["№ электровелосипеда", d.bike.serial_number || "—"],
    ["Рама", d.bike.frame_number || "—"],
    ["Мотор", d.bike.motor_number || "—"],
    ["Цвет", d.bike.color || "—"],
    ["Оценочная стоимость", d.bike.estimated_value ? `${Number(d.bike.estimated_value).toLocaleString("ru-RU")} рублей` : "—"],
    ["АКБ", d.bike.battery_count ? `${d.bike.battery_count} шт.` : "—"],
  ];

  return {
    pageSize: "A4",
    pageMargins: [40, 40, 40, 40],
    defaultStyle: { font: "Roboto", fontSize: 10, lineHeight: 1.3 },
    content: [
      { text: `Акт приёма-передачи к договору аренды № ${d.contractNumber || "—"}`, bold: true, fontSize: 13, alignment: "center", margin: [0, 0, 0, 10] },
      {
        columns: [
          { text: `г. ${d.city || "Москва"}`, alignment: "left" },
          { text: fmtDateRu(d.date), alignment: "right" },
        ],
        margin: [0, 0, 0, 10],
      },
      {
        text: [
          "Индивидуальный предприниматель Гурьева Виктория Сергеевна, именуемая в дальнейшем «Арендодатель», с одной стороны, и ",
          { text: d.customer.full_name, bold: true },
          ", именуемый(-ая) в дальнейшем «Арендатор», с другой стороны, составили настоящий Акт о нижеследующем:",
        ],
        margin: [0, 0, 0, 8],
      },
      { text: "1. Арендодатель передал, а Арендатор принял во временное владение и пользование следующий электрический велосипед:" },
      {
        table: {
          widths: ["35%", "65%"],
          body: bikeRows.map(([k, v]) => [
            { text: k, bold: true },
            { text: String(v) },
          ]),
        },
        margin: [0, 6, 0, 8],
      },
      { text: "2. Велосипед передан в технически исправном состоянии, в полной комплектации, чистом внешнем виде. Замечаний к внешнему виду и техническому состоянию у Арендатора нет." },
      { text: `3. Срок аренды: с ${fmtDateTimeRu(d.startDate)} г. по ${fmtDateTimeRu(d.endDate)} г. (${d.periodDays} календарных дней).`, margin: [0, 4, 0, 0] },
      { text: `4. Стоимость арендной платы: ${moneyWords(d.amount)}. Обеспечительный платёж (залог): ${moneyWords(d.deposit)}.`, margin: [0, 4, 0, 0] },
      { text: "5. Арендатор подтверждает получение Велосипеда и принимает на себя риск его случайной гибели или повреждения с момента подписания настоящего Акта.", margin: [0, 4, 0, 8] },

      { text: "Подписи Сторон:", bold: true, margin: [0, 16, 0, 6] },
      {
        table: {
          widths: ["50%", "50%"],
          body: [
            [
              { text: "Арендодатель", bold: true },
              { text: "Арендатор", bold: true },
            ],
            [
              { text: "ИП Гурьева В.С.\n_________________ / Гурьева В.С.", margin: [0, 12, 0, 0] },
              { text: `${d.customer.full_name}\n_________________ / ${shortName(d.customer.full_name)}`, margin: [0, 12, 0, 0] },
            ],
          ],
        },
      },
    ],
  };
}

const toBlob = (docDef: any): Promise<Blob> => {
  ensureFonts();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("PDF generation timed out")), 30000);
    try {
      (pdfMake as any).createPdf(docDef).getBlob((b: Blob) => {
        clearTimeout(timer);
        resolve(b);
      });
    } catch (e) {
      clearTimeout(timer);
      reject(e);
    }
  });
};

export async function buildContractPdfBlob(d: ContractData): Promise<Blob> {
  return toBlob(buildContractDoc(d));
}
export async function buildHandoverPdfBlob(d: ContractData): Promise<Blob> {
  return toBlob(buildHandoverDoc(d));
}
