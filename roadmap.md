# Employee work schedule
- [x] Продление аренды с длинной историей: лимит примечаний увеличен до 20 000 символов; на временной записи проверены продление с 1 958 до 2 030 символов, новая дата и запись доплаты; тестовые данные удалены.
- [x] Списания товаров не уменьшают прибыль в отчётах; кнопка «Списать» доступна менеджеру; продажа за 0 ₽ запрещена. 4 теста прошли; отчёт Лухмановской сверен с базой, отказ продажи за 0 ₽ проверен на экране; кнопка под менеджером не проверялась.
- [x] Приложение №3 повторяет текст обычного договора (с правками этой аренды и шаблоном точки) с данными нового велосипеда; проверено тестом и чтением готового PDF (4 страницы). Замена через экран с реальной арендой после этой правки не прогонялась.
- [x] Замена велосипеда: отдельная кнопка в арендах, одна операция в базе (аренда, оба статуса, история) и Приложение №3 без переформирования договора; статус велосипеда при возврате, отмене и удалении аренды ставит база. Проверено тестовым менеджером в Чебоксарах: замена с первого раза, список аренд и вкладка велосипедов обновились, PDF прочитан, чужая точка отклонена; тестовые записи удалены. Не исправлялись существующие расхождения: №6, №18, №10, №42 числятся в двух действующих договорах, №28 и №43 «в аренде» без договора, №16 «свободен» при действующем договоре.
- [x] Исправить задержку списка велосипедов при новой аренде: параллельная предварительная загрузка по точке, ограничение ожидания и повторная попытка; 9 тестов прошли, под тестовым сотрудником проверены 43 варианта, выбор на двух размерах экрана и восстановление после сбоя; временная роль удалена.
- [x] Заменить карточку клиента на Word с понятными таблицами; 9 тестов прошли, скачивание проверено тестовым сотрудником, документ прошёл проверку и просмотр после преобразования в PDF; действующие права доступа сохранены.
- [x] Выгрузка карточки клиента на один лист Excel для владельца, босса CRM и менеджера с серверной проверкой роли и доступных точек; 6 тестов прошли, скачивание и содержимое файла проверены тестовым сотрудником.
- [x] Исправить исключение готовых велосипедов из новой аренды; тестовый велосипед с завершённым ремонтом выбран через экран. №34 уже занят действующей арендой №201.
- [x] Исправить количество выбранных АКБ при создании и повторном сохранении: 10 тестов прошли, тестовая аренда сохранила 2 АКБ при ручном нуле и прочитана обратно через экран; в PDF подтверждено «2 шт.» и оба номера. Старые PDF не переписывались, тестовые записи и документы удалены.
- [x] Чебоксары «Ярморочная 15»: скопировать шаблоны Люблино с новым адресом и 205 товаров с себестоимостью и нулевым остатком; сверка сохранённых данных успешна.
- [x] Add a saved work schedule visible to staff of the selected location.
- [x] Add shift creation/editing/deletion for owner, boss CRM and managers of the location.
- [x] Remove Trackers from navigation without deleting tracker data.
- [x] Verify manager create/edit/delete and persistence, master read-only access and location restriction, desktop/mobile display; six tests pass.

# Shift report correction
- [x] Include issued rentals on their issuance date, not draft creation date.
- [x] Show cash deposits received and returned separately from revenue and include them in cash balance.
- [x] Refresh current shift after operations and display query failures.
- [x] Run calculation tests and verify available live data (6 tests; today's Люблино: 4500 revenue, 2000 deposit).
- [ ] Verify authenticated report screen: requesting user's account unavailable for preview sign-in.

# Managers: remove daily reports
- [x] Hide daily report screens from managers (nav + direct URL access).
- [x] Keep owner and boss CRM access unchanged.
- [x] Verify manager no longer sees the daily report entry and cannot open it by URL.

# StarLine tracker live tracking
- [ ] Needs App ID / Secret from StarLine developer portal + account login (blocked: credentials not yet provided).- [ ] StarLine: список трекеров — отложено пользователем
- [x] Склад: удаление товара для owner и boss
