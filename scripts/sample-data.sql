-- Sample data, development only: stock for the catalog products it uses and a retired chair, a few
-- contacts (four with a nota), five employees, a login per role on four of them, their punches from
-- 10 to 18 October 2026, fifty-five orders between 1 and 18 October (the brief's three among them),
-- three counts, the orders' and standalone cash movements (two deposits in December), twenty-two
-- entregas de efectivo, six quotes, and three cuentas de cobro. Its lines and counts name catalog.sql's
-- products, so it runs after it.
-- `npm run db:seed` loads it into the local D1 after settings-defaults.sql and catalog.sql;
-- deploy.yml never applies it. Idempotent: a product whose name exists, a contact whose document
-- exists, an employee whose contact exists, a login whose username exists, a punch whose employee and
-- day exist, or an order, count, movement, entrega, quote or cuenta de cobro whose id exists, is
-- skipped, so a password admin set survives. Writes no events row.
-- Every JSON must pass its Zod schema in the services; sample-data.test.ts checks it.

-- The catalog's products the orders use have no inventory row, so they come at 0 units and every
-- order would warn of a shortage: they get the Design Brief's stock, only while still at 0, so a
-- count or an edit survives a second run.
UPDATE products SET total_quantity = sample.column2
FROM (VALUES
	('Sillas Tiffany', 800),
	('Mesas Redondas', 60),
	('Copas para Vino Tinto', 900),
	('Tenedores Grandes', 900),
	('Platos Cuadrados Fuerte Grande', 700),
	('Samovares 12 Litros', 18),
	('Quinciañero', 24),
	('Tablones', 100),
	('Mesas Cuadradas', 100),
	('Sillas plásticas para Adultos', 100),
	('Sillas para Niños', 100),
	('Sobremanteles 150cm X 150cm para mesas redondas y tablones', 100),
	('Platos Base Acero Inoxidable', 100),
	('Platos Base Mimbre (Redondo)', 100),
	('Platos Redondos Base', 100),
	('Platos Cuadrados Base', 100),
	('Platos para Mantequilla', 100),
	('Pocilletas', 100),
	('Pocillos para café', 100),
	('Bandejas de Cristal', 100),
	('Samovares de 13 litros', 100),
	('Bowl grande', 100),
	('Cucharón grande', 100),
	('Cuchara de Gin Tonic', 100),
	('Vaso pequeño para gaseosa o jugo', 100),
	('Cuchara Medidora', 100),
	('Soporte para tortas metálico mediano', 100),
	('Soporte para Torta Metalico Pequeño', 100),
	('Base giratoria para torta', 100),
	('Cucharón pequeño', 100),
	('Platos para Pocillos', 100),
	('Almendreras', 100),
	('Vasos Roqueros', 100),
	('Vaso Cervecero', 100),
	('Vasos para Agua', 100),
	('Copas para Agua', 100),
	('Copas para Vino Blanco', 100),
	('Copas de Jerez', 100),
	('Copas de Coctel', 100),
	('Copas para Champaña', 100),
	('Copas de Aguardiente', 100),
	('Copas para Helado', 100),
	('Copas de Margarita', 100),
	('Copas para Salpicón', 100),
	('Decanter', 100),
	('Cuchara Grande', 100),
	('Cuchillos', 100),
	('Palitas para Mantequilla', 100),
	('Pinzas para Servir', 100),
	('Cucharas para Servir', 100),
	('Tapa Platos (Redondo)', 100),
	('Jarras en Acero', 100),
	('Hieleras en Acero con Pinza', 100),
	('Baúl para Regalos', 100),
	('Ceniceros de vidrio', 100),
	('Cafeteras en Porcelana', 100),
	('Tablones para Niños', 100),
	('Platos Cuadrados Postre', 100),
	('Platos Redondos Entrada', 100),
	('Platos Redondos Postre', 100),
	('Platos Redondos Hondos', 100),
	('Azucareras de Porcelana', 100),
	('Copas de Tequila', 100)
) AS sample
WHERE products.name = sample.column1 AND 0 = products.total_quantity;

-- Retired, and on no order: quote #2 holds it, so «Duplicar» leaves it out.
INSERT INTO products (name, category, rental_price, total_quantity, active, created_at, created_by, updated_at, updated_by)
SELECT 'Silla Rimax', 'CHAIRS_TABLES', 1500, 300, 0, unixepoch(), 'system', unixepoch(), 'system'
WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = 'Silla Rimax');

-- A client who gave no document gets a fixed automatic one, `@` and 8 Crockford base32 symbols, as
-- the app would make up; fixed so a second run finds it.
INSERT INTO contacts (phone, full_name, document_id, labels, attributes, created_at, created_by, updated_at, updated_by)
SELECT column1, column2, column3, column4, column5, unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	('573104428890', 'Luz Marina Restrepo', '1036452118', '[]', '{"email":"luzmarina.r@gmail.com","address_1":"Cra 43A #18-95, El Poblado","address_2":"Salón Social Torre Verde, piso 2"}'),
	('573007712043', 'Jorge Iván Betancur', '@7Q2M9KXA', '["BANNED"]', '{}'),
	('573119085512', 'Wilson Muñoz', '98552017', '["TRANSPORTER"]', '{"bank_account":"Nequi 311 908 5512"}'),
	('573125557788', 'Paula Andrea Ríos', '@3HWD8RNE', '["DECORATOR"]', '{}'),
	('13055550142', 'Emily Carter', '@C5VB0PZT', '[]', '{"email":"emily.carter@example.com"}'),
	('573006152290', 'Diana Zuluaga', '@4MZT7QJD', '[]', '{"address_1":"Calle 10 Sur #50-120, El Poblado","address_2":"Club Campestre Las Palmas, salón Orquídea"}'),
	('573128904417', 'Carolina Gómez Vélez', '1152203874', '[]', '{"address_1":"Cra 81 #34-56, Belén","address_2":"Unidad Altos del Rodeo, salón comunal"}'),
	('573046671230', 'Salón de Eventos Villa Fernanda', '901334578-7', '[]', '{"email":"eventos@villafernanda.com.co","address_1":"Km 4 vía Las Palmas","address_2":"Salón de Eventos Villa Fernanda, parqueadero 2"}'),
	('573215508842', 'Andrés Felipe Cano', '@8KDN4TWR', '[]', '{}'),
	('573017733905', 'Colegio Monte Verde', '890904123-7', '[]', '{"address_1":"Calle 2 Sur #25-40, El Poblado","address_2":"Entrada por el coliseo"}'),
	('573164420981', 'Beatriz Elena Ochoa', '42889016', '[]', '{"address_1":"Vereda El Chuscal km 3, Envigado","address_2":"Finca Villa Carmen, portón blanco después del puente"}'),
	('573105549217', 'Juan Camilo Arbeláez', '@2RXF6HMB', '[]', '{"address_1":"Cra 45 #75 Sur-30, Sabaneta","address_2":"Casa 14, conjunto Cañaveral"}'),
	('573122268804', 'Hernán Darío Zapata', '15387620', '["TRANSPORTER"]', '{"bank_account":"Bancolombia ahorros 245-118903-41"}'),
	('573137724518', 'Sebastián Mejía', '1017234590', '["WAITER"]', '{"bank_account":"Nequi 313 772 4518"}'),
	('573158841203', 'Valentina Arango', '1037619844', '["WEDDING_PLANNER"]', '{"email":"valentina@arangoeventos.co"}'),
	('573176630492', 'Mateo Londoño', '1020456781', '["BARISTA","BARTENDER"]', '{}'),
	('573189952074', 'Natalia Cardona', '43987125', '["BARISTA"]', '{}'),
	('576045765100', 'Postobón S.A.', '890903939-5', '[]', '{}')
) AS sample
WHERE true -- SQLite reads ON CONFLICT after a SELECT only past a WHERE
ON CONFLICT (document_id) DO NOTHING;

-- Their remarks are notas, one each, signed by system; one whose contact and text exist is skipped.
INSERT INTO notes (entity_type, entity_id, body, created_at, created_by, updated_at, updated_by)
SELECT 'CONTACT', contacts.id, sample.column2, unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	('1036452118', 'Prefiere que lo llamen después de las 2'),
	('@3HWD8RNE', 'Arreglos florales y centros de mesa'),
	('1017234590', 'Trae su propio uniforme'),
	('1020456781', 'Coctelería y estación de café')
) AS sample
JOIN contacts ON contacts.document_id = sample.column1
WHERE NOT EXISTS (
	SELECT 1 FROM notes WHERE entity_type = 'CONTACT' AND entity_id = contacts.id AND body = sample.column2
);

-- Two clients who wrote from WhatsApp: Mayra hid her number behind a username, so she has only that
-- and an automatic document, as «Cliente nuevo» leaves it; Daniela gave both.
INSERT INTO contacts (phone, whatsapp, full_name, document_id, labels, attributes, created_at, created_by, updated_at, updated_by)
SELECT column1, column2, column3, column4, '[]', '{}', unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	(NULL, 'MayC47', 'Mayra Castaño', '@9TNB5WQE'),
	('573014456720', 'DaniOspina', 'Daniela Ospina', '1040338912')
) AS sample
WHERE true -- SQLite reads ON CONFLICT after a SELECT only past a WHERE
ON CONFLICT (document_id) DO NOTHING;

-- Five employees, each on its own contact with a real ID number: four still employed, one a login
-- each below, and one who left in June, with no login and no punches.
INSERT INTO contacts (phone, full_name, document_id, labels, attributes, created_at, created_by, updated_at, updated_by)
SELECT column1, column2, column3, '[]', '{}', unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	('573158840271', 'Gloria Patricia Arango', '43562781'),
	('573017265439', 'Natalia Cardona', '1037598420'),
	('573206613087', 'Jhon Fredy Osorio', '1128401956'),
	('573148092215', 'Luis Alberto Mejía', '71698342'),
	('573005519648', 'Óscar Darío Restrepo', '1017224563')
) AS sample
WHERE true -- SQLite reads ON CONFLICT after a SELECT only past a WHERE
ON CONFLICT (document_id) DO NOTHING;

INSERT INTO employees (contact_id, attributes, created_at, created_by, updated_at, updated_by)
SELECT (SELECT id FROM contacts WHERE document_id = column1), column2, unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	('43562781', '{"monthly_salary":3200000,"position":"Gerente","salary_bank_account":"Bancolombia ahorros 102-845631-27","employment":[{"start":"2019-02-04","end":null}]}'),
	('1037598420', '{"monthly_salary":2100000,"position":"Ventas","salary_bank_account":"Bancolombia ahorros 245-118903-54","employment":[{"start":"2022-07-11","end":null}]}'),
	('1128401956', '{"monthly_salary":1750905,"position":"Bodega","salary_bank_account":"Nequi 320 661 3087","employment":[{"start":"2021-03-01","end":"2021-12-23"},{"start":"2023-01-16","end":null}]}'),
	('71698342', '{"monthly_salary":1900000,"position":"Conductor","salary_bank_account":"Davivienda ahorros 0570 1946 2208","employment":[{"start":"2020-09-14","end":null}]}'),
	('1017224563', '{"monthly_salary":1750905,"position":"Auxiliar de bodega","salary_bank_account":"Nequi 300 551 9648","employment":[{"start":"2024-03-04","end":"2026-06-30"}]}')
) AS sample
WHERE true -- SQLite reads ON CONFLICT after a SELECT only past a WHERE
ON CONFLICT (contact_id) DO NOTHING;

-- A login per role, each on its employee, with no password: the empty hash matches none, and none
-- is in the repository. Each signs in once admin sets one in Logins › Contraseña.
INSERT INTO users (username, roles, employee_id, password_hash, password_salt, password_iterations, created_at, created_by, updated_at, updated_by)
SELECT column1, column2,
	(SELECT employees.id FROM employees JOIN contacts ON contacts.id = employees.contact_id WHERE contacts.document_id = column3),
	'', '', 10000, unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	('gerente', '["MANAGER"]', '43562781'),
	('representante', '["SALES"]', '1037598420'),
	('bodega', '["WAREHOUSE"]', '1128401956'),
	('conductor', '["DRIVER"]', '71698342')
) AS sample
WHERE true -- SQLite reads ON CONFLICT after a SELECT only past a WHERE
ON CONFLICT (username) DO NOTHING;

-- Saturday 10 to Sunday 18 October 2026, so Horas shows the week of the 12th whole. Its settlement's
-- extra hours, Saturday 10 to Friday 16, fill the seven rows with the default settings (7 ordinary
-- hours, night from 19:00 to 06:00): the night surcharge (bodega on Tuesday 13 and conductor on
-- Friday 16 starting before 06:00), daytime and night overtime (conductor on Saturday 10 until
-- 22:00), daytime and night recargo festivo (Sunday 11, and Monday 12, Día de la Raza), and
-- daytime and night holiday overtime (conductor on Sunday 11 until 23:00). Nobody
-- punched on Thursday 15. No settlement: Nómina works the draft out when it opens.
INSERT INTO timesheets (employee_id, work_date, morning_in, morning_out, afternoon_in, afternoon_out, created_at, created_by, updated_at, updated_by)
SELECT (SELECT employees.id FROM employees JOIN contacts ON contacts.id = employees.contact_id WHERE contacts.document_id = column1),
	column2, column3, column4, column5, column6, unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	('43562781', '2026-10-10', '08:00', '12:00', NULL, NULL),
	('43562781', '2026-10-13', '08:00', '12:00', '13:00', '16:00'),
	('43562781', '2026-10-14', '08:00', '12:00', '13:00', '18:00'),
	('43562781', '2026-10-16', '08:00', '12:00', '13:00', '16:00'),
	('43562781', '2026-10-17', '08:00', '12:00', NULL, NULL),
	('1037598420', '2026-10-10', '08:00', '12:00', '13:00', '16:00'),
	('1037598420', '2026-10-13', '08:00', '12:00', '13:00', '16:00'),
	('1037598420', '2026-10-14', '08:00', '12:00', '13:00', '16:00'),
	('1037598420', '2026-10-16', '08:00', '12:00', '13:00', '16:30'),
	('1037598420', '2026-10-17', '08:00', '12:00', NULL, NULL),
	('1128401956', '2026-10-10', '08:00', '12:00', '13:00', '16:00'),
	('1128401956', '2026-10-11', '07:00', '12:00', NULL, NULL),
	('1128401956', '2026-10-12', '08:00', '12:00', NULL, NULL),
	('1128401956', '2026-10-13', '05:30', '12:00', '13:00', '16:00'),
	('1128401956', '2026-10-14', '08:00', '12:00', '13:00', '16:00'),
	('1128401956', '2026-10-16', '08:00', '12:00', '13:00', '18:00'),
	('1128401956', '2026-10-17', '08:00', '12:00', '13:00', '16:00'),
	('71698342', '2026-10-10', '07:00', '12:00', '14:00', '22:00'),
	('71698342', '2026-10-11', '08:00', '12:00', '14:00', '23:00'),
	('71698342', '2026-10-12', '08:00', '11:00', '18:00', '22:00'),
	('71698342', '2026-10-13', '08:00', '12:00', '13:00', '16:00'),
	('71698342', '2026-10-14', '08:00', '12:00', '13:00', '16:00'),
	('71698342', '2026-10-16', '05:00', '12:00', '13:00', '14:00'),
	('71698342', '2026-10-17', '07:00', '12:00', '14:00', '20:00'),
	('71698342', '2026-10-18', '08:00', '12:00', NULL, NULL)
) AS sample
WHERE true -- SQLite reads ON CONFLICT after a SELECT only past a WHERE
ON CONFLICT (employee_id, work_date) DO NOTHING;

-- Cuentas de cobro, Postobón's, ahead of the orders that point to them: #1060 and #1061 bill in Nº
-- 4794, #1072 is left to try «Emitir cuenta de cobro» and «Editar»; #1073 alone in Nº 4795, paid on
-- it and then cancelled, so it reads «Anulada»; #1074, still `CONFIRMED` with an advance, alone in Nº
-- 4796, which prints «ABONOS» and «SALDO A PAGAR» and goes with the truck. Their explicit ids leave the
-- sequence as if it had been set to 4793 and these were the first ones issued, so the next is Nº 4797.
INSERT INTO receivables (id, client_id, issue_date, attributes, created_at, created_by, updated_at, updated_by)
SELECT column1, contacts.id, column2, '{"payment_terms":"Contado"}', unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES (4794, '2026-10-13'), (4795, '2026-10-09'), (4796, '2026-10-14')) AS sample
JOIN contacts ON contacts.document_id = '890903939-5'
WHERE true -- SQLite reads ON CONFLICT after a SELECT only past a WHERE
ON CONFLICT (id) DO NOTHING;

-- Fifty-two orders, every delivery and pickup from Thursday 1 to Sunday 18 October 2026, their
-- statuses read as if today were Wednesday 14: picked up before it `COMPLETED`, out with the client
-- across it `DELIVERED`, its own trips somewhere along the way, after it `CONFIRMED`, and a few
-- `CANCELLED`. The Design Brief's #1043 and #1051 keep their weekdays, #1047 is `DELIVERED` to try
-- editing and an extension. Busiest Friday to Sunday; the 12th's holiday has trips, #1043 and #1031
-- deliver at the same date and time, and the chairs and tables are short on the 16th, so each warning
-- shows. Explicit ids and fixed tokens, so a second
-- run finds them. Clients, carriers and products are looked up by document and name, never by a
-- rowid another seed run may have moved. Each line is `[name, qty]`, priced here from the catalog
-- with the formula, so the totals can't drift; a client's own trip is at the company's address.
WITH venues (venue, address_1, address_2) AS (VALUES
	('torre-verde', 'Cra 43A #18-95, El Poblado', 'Salón Social Torre Verde, piso 2'),
	('las-palmas', 'Calle 10 Sur #50-120, El Poblado', 'Club Campestre Las Palmas, salón Orquídea'),
	('laureles', 'Calle 49 #70-35, Laureles', 'Casa de dos pisos, reja negra'),
	('salon-laureles', 'Cra 70 #44-21, Laureles', 'Salón de eventos, segundo piso'),
	('chuscal', 'Vereda El Chuscal km 3, Envigado', 'Finca Villa Carmen, portón blanco después del puente'),
	('rodeo', 'Cra 81 #34-56, Belén', 'Unidad Altos del Rodeo, salón comunal'),
	('villa-fernanda', 'Km 4 vía Las Palmas', 'Salón de Eventos Villa Fernanda, parqueadero 2'),
	('colegio', 'Calle 2 Sur #25-40, El Poblado', 'Colegio Monte Verde, entrada por el coliseo'),
	('sabaneta', 'Cra 45 #75 Sur-30, Sabaneta', 'Casa 14, conjunto Cañaveral'),
	('estadio', 'Cra 74 #48-10, Estadio', 'Apartamento 502, torre 3')
),
sample (id, token, document_id, status, event_date, venue, rental_days, discount_percent, transport_cost, deposit_amount,
	delivery_date, delivery_method, delivery_time, delivery_carrier, pickup_date, pickup_method, pickup_time, pickup_carrier, lines) AS (VALUES
	(1001, NULL, '1036452118', 'COMPLETED', '2026-10-02', 'torre-verde', 1, 0, 120000, 100000,
		'2026-10-01', 'COMPANY_DELIVERY', '15:00', NULL, '2026-10-03', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",50],["Mesas Redondas",5],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",5]]'),
	(1002, NULL, '@2RXF6HMB', 'COMPLETED', '2026-10-03', 'sabaneta', 1, 0, 60000, 50000,
		'2026-10-02', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-04', 'COMPANY_PICKUP', '16:00', NULL,
		'[["Sillas Tiffany",40],["Platos Cuadrados Fuerte Grande",40],["Tenedores Grandes",40],["Copas para Vino Tinto",40]]'),
	(1003, NULL, '901334578-7', 'COMPLETED', '2026-10-03', 'villa-fernanda', 2, 5, 220000, 200000,
		'2026-10-02', 'EXTERNAL_CARRIER', '14:00', '98552017', '2026-10-05', 'EXTERNAL_CARRIER', '08:00', '98552017',
		'[["Sillas Tiffany",150],["Mesas Redondas",15],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",15],["Copas para Vino Tinto",150],["Quinciañero",6]]'),
	(1004, NULL, '@C5VB0PZT', 'CANCELLED', '2026-10-03', 'estadio', 1, 0, 60000, 50000,
		'2026-10-02', 'COMPANY_DELIVERY', '16:00', NULL, '2026-10-04', 'COMPANY_PICKUP', '11:00', NULL,
		'[["Sillas Tiffany",30],["Copas para Vino Tinto",30],["Manteles para Mesas Cuadradas — Azul rey",4]]'),
	(1005, NULL, '@8KDN4TWR', 'COMPLETED', '2026-10-04', 'salon-laureles', 1, 0, 0, 0,
		'2026-10-03', 'CLIENT_PICKUP', '08:00', NULL, '2026-10-05', 'CLIENT_RETURN', NULL, NULL,
		'[["Sillas Tiffany",30],["Manteles para Mesas Cuadradas — Rojo",6]]'),
	(1006, NULL, '42889016', 'COMPLETED', '2026-10-03', 'chuscal', 1, 0, 150000, 100000,
		'2026-10-02', 'COMPANY_DELIVERY', '11:00', NULL, '2026-10-04', 'COMPANY_PICKUP', '09:00', NULL,
		'[["Sillas Tiffany",80],["Mesas Redondas",8],["Manteles para Mesas Cuadradas — Dorado chinz",8],["Samovares 12 Litros",3]]'),
	(1007, NULL, '890904123-7', 'COMPLETED', '2026-10-07', 'colegio', 1, 7, 80000, 0,
		'2026-10-06', 'COMPANY_DELIVERY', '07:00', NULL, '2026-10-07', 'COMPANY_PICKUP', '17:00', NULL,
		'[["Sillas Tiffany",200],["Mesas Redondas",20]]'),
	(1008, NULL, '@4MZT7QJD', 'COMPLETED', '2026-10-09', 'las-palmas', 1, 0, 90000, 100000,
		'2026-10-08', 'COMPANY_DELIVERY', '10:00', NULL, '2026-10-10', 'COMPANY_PICKUP', '09:00', NULL,
		'[["Sillas Tiffany",60],["Samovares 12 Litros",4],["Platos Cuadrados Fuerte Grande",60],["Tenedores Grandes",60]]'),
	(1009, NULL, '1152203874', 'COMPLETED', '2026-10-10', 'rodeo', 2, 0, 80000, 100000,
		'2026-10-09', 'COMPANY_DELIVERY', '14:00', NULL, '2026-10-11', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",70],["Mesas Redondas",7],["Manteles para Mesas Cuadradas — Verde antioquia",7],["Copas para Vino Tinto",70]]'),
	(1010, NULL, '@7Q2M9KXA', 'COMPLETED', '2026-10-10', 'laureles', 2, 0, 0, 50000,
		'2026-10-09', 'CLIENT_PICKUP', '08:00', NULL, '2026-10-12', 'CLIENT_RETURN', NULL, NULL,
		'[["Sillas Tiffany",40],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",4]]'),
	(1011, NULL, '901334578-7', 'COMPLETED', '2026-10-10', 'villa-fernanda', 2, 5, 220000, 200000,
		'2026-10-09', 'EXTERNAL_CARRIER', '15:00', '15387620', '2026-10-11', 'EXTERNAL_CARRIER', '08:00', '15387620',
		'[["Sillas Tiffany",180],["Mesas Redondas",18],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",18],["Copas para Vino Tinto",180],["Tenedores Grandes",180],["Platos Cuadrados Fuerte Grande",180],["Quinciañero",8]]'),
	(1012, NULL, '1036452118', 'COMPLETED', '2026-10-10', 'torre-verde', 1, 0, 120000, 50000,
		'2026-10-10', 'COMPANY_DELIVERY', '08:00', NULL, '2026-10-11', 'COMPANY_PICKUP', '18:00', NULL,
		'[["Sillas Tiffany",40],["Copas para Vino Tinto",40]]'),
	(1013, NULL, '42889016', 'CANCELLED', '2026-10-11', 'chuscal', 1, 0, 150000, 100000,
		'2026-10-10', 'COMPANY_DELIVERY', '10:00', NULL, '2026-10-12', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",60],["Mesas Redondas",6]]'),
	(1014, NULL, '@8KDN4TWR', 'COMPLETED', '2026-10-11', 'salon-laureles', 1, 0, 60000, 50000,
		'2026-10-10', 'COMPANY_DELIVERY', '16:00', NULL, '2026-10-12', 'COMPANY_PICKUP', '09:00', NULL,
		'[["Sillas Tiffany",50],["Manteles para Mesas Cuadradas — Azul rey",5],["Copas para Vino Tinto",50]]'),
	(1015, NULL, '@2RXF6HMB', 'COMPLETED', '2026-10-12', 'sabaneta', 1, 0, 60000, 50000,
		'2026-10-11', 'COMPANY_DELIVERY', '15:00', NULL, '2026-10-13', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",30],["Platos Cuadrados Fuerte Grande",30],["Tenedores Grandes",30]]'),
	(1016, NULL, '@C5VB0PZT', 'COMPLETED', '2026-10-11', 'estadio', 1, 0, 0, 0,
		'2026-10-10', 'CLIENT_PICKUP', '09:00', NULL, '2026-10-12', 'CLIENT_RETURN', NULL, NULL,
		'[["Sillas Tiffany",20],["Copas para Vino Tinto",20]]'),
	(1017, NULL, '1152203874', 'DELIVERED', '2026-10-10', 'rodeo', 3, 0, 80000, 100000,
		'2026-10-09', 'COMPANY_DELIVERY', '11:00', NULL, '2026-10-15', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",40],["Mesas Redondas",4],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",4]]'),
	(1018, NULL, '890904123-7', 'COMPLETED', '2026-10-13', 'colegio', 1, 0, 80000, 0,
		'2026-10-12', 'COMPANY_DELIVERY', '15:00', NULL, '2026-10-13', 'COMPANY_PICKUP', '17:00', NULL,
		'[["Sillas Tiffany",120],["Mesas Redondas",12],["Samovares 12 Litros",6]]'),
	(1019, NULL, '@7Q2M9KXA', 'DELIVERED', '2026-10-14', 'laureles', 2, 0, 60000, 50000,
		'2026-10-13', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-15', 'COMPANY_PICKUP', NULL, NULL,
		'[["Sillas Tiffany",30],["Mesas Redondas",3],["Manteles para Mesas Cuadradas — Rojo",3]]'),
	(1047, 'k7f2q9m4x1047', '@4MZT7QJD', 'DELIVERED', '2026-10-14', 'las-palmas', 2, 0, 220000, 150000,
		'2026-10-13', 'EXTERNAL_CARRIER', '14:00', '98552017', '2026-10-16', 'EXTERNAL_CARRIER', '09:00', '98552017',
		'[["Sillas Tiffany",100],["Mesas Redondas",10],["Copas para Vino Tinto",100]]'),
	(1020, NULL, '42889016', 'DELIVERED', '2026-10-15', 'chuscal', 1, 0, 150000, 100000,
		'2026-10-14', 'COMPANY_DELIVERY', '08:00', NULL, '2026-10-16', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",40],["Mesas Redondas",4],["Manteles para Mesas Cuadradas — Verde antioquia",4],["Quinciañero",4]]'),
	(1021, NULL, '@8KDN4TWR', 'OUT_FOR_DELIVERY', '2026-10-14', 'salon-laureles', 1, 0, 60000, 50000,
		'2026-10-14', 'COMPANY_DELIVERY', '11:00', NULL, '2026-10-16', 'COMPANY_PICKUP', '11:00', NULL,
		'[["Sillas Tiffany",40],["Copas para Vino Tinto",40],["Platos Cuadrados Fuerte Grande",40]]'),
	(1022, NULL, '901334578-7', 'PICKED', '2026-10-16', 'villa-fernanda', 3, 0, 220000, 200000,
		'2026-10-14', 'EXTERNAL_CARRIER', '15:00', '15387620', '2026-10-17', 'EXTERNAL_CARRIER', '09:00', '15387620',
		'[["Sillas Tiffany",100],["Mesas Redondas",10],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",10],["Copas para Vino Tinto",100],["Samovares 12 Litros",4]]'),
	(1023, NULL, '890904123-7', 'CONFIRMED', '2026-10-15', 'colegio', 1, 0, 80000, 0,
		'2026-10-14', 'COMPANY_DELIVERY', '16:00', NULL, '2026-10-15', 'COMPANY_PICKUP', '14:00', NULL,
		'[["Sillas Tiffany",100],["Mesas Redondas",10]]'),
	(1024, NULL, '@C5VB0PZT', 'PICKED', '2026-10-15', 'estadio', 1, 0, 0, 30000,
		'2026-10-14', 'CLIENT_PICKUP', '17:00', NULL, '2026-10-15', 'CLIENT_RETURN', NULL, NULL,
		'[["Sillas Tiffany",24],["Manteles para Mesas Cuadradas — Azul rey",4],["Copas para Vino Tinto",24]]'),
	(1025, NULL, '1152203874', 'COMPLETED', '2026-10-13', 'rodeo', 1, 0, 80000, 50000,
		'2026-10-12', 'COMPANY_DELIVERY', '10:00', NULL, '2026-10-14', 'COMPANY_PICKUP', '08:00', NULL,
		'[["Sillas Tiffany",30],["Copas para Vino Tinto",30]]'),
	(1026, NULL, '@2RXF6HMB', 'OUT_FOR_PICKUP', '2026-10-13', 'sabaneta', 1, 0, 60000, 50000,
		'2026-10-13', 'COMPANY_DELIVERY', '08:00', NULL, '2026-10-14', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",40],["Platos Cuadrados Fuerte Grande",40],["Tenedores Grandes",40]]'),
	(1027, NULL, '@4MZT7QJD', 'DELIVERED', '2026-10-13', 'las-palmas', 1, 0, 90000, 50000,
		'2026-10-13', 'COMPANY_DELIVERY', '16:00', NULL, '2026-10-14', 'COMPANY_PICKUP', '15:00', NULL,
		'[["Sillas Tiffany",50],["Manteles para Mesas Cuadradas — Dorado chinz",5],["Mesas Redondas",5]]'),
	(1028, NULL, '1036452118', 'DELIVERED', '2026-10-11', 'torre-verde', 2, 0, 0, 50000,
		'2026-10-10', 'CLIENT_PICKUP', '09:00', NULL, '2026-10-14', 'CLIENT_RETURN', NULL, NULL,
		'[["Sillas Tiffany",30],["Copas para Vino Tinto",30]]'),
	(1051, 'r3w8d1z6p1051', '@7Q2M9KXA', 'CONFIRMED', '2026-10-17', 'laureles', 2, 3, 60000, 100000,
		'2026-10-15', 'CLIENT_PICKUP', '08:00', NULL, '2026-10-18', 'EXTERNAL_CARRIER', '09:00', '98552017',
		'[["Sillas Tiffany",60],["Mesas Redondas",6]]'),
	(1029, NULL, '42889016', 'PICKED', '2026-10-16', 'chuscal', 2, 0, 150000, 100000,
		'2026-10-15', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-17', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",70],["Mesas Redondas",6],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",6],["Samovares 12 Litros",2]]'),
	(1030, NULL, '@8KDN4TWR', 'CONFIRMED', '2026-10-15', 'salon-laureles', 1, 0, 60000, 50000,
		'2026-10-15', 'COMPANY_DELIVERY', '14:00', NULL, '2026-10-16', 'COMPANY_PICKUP', '16:00', NULL,
		'[["Sillas Tiffany",30],["Manteles para Mesas Cuadradas — Rojo",3]]'),
	(1043, 'b5n0t4h8j1043', '1036452118', 'CONFIRMED', '2026-10-17', 'torre-verde', 2, 5, 180000, 200000,
		'2026-10-16', 'COMPANY_DELIVERY', '14:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '09:00', NULL,
		'[["Sillas Tiffany",120],["Mesas Redondas",12],["Copas para Vino Tinto",120]]'),
	(1031, NULL, '1152203874', 'CONFIRMED', '2026-10-17', 'rodeo', 1, 0, 80000, 100000,
		'2026-10-16', 'COMPANY_DELIVERY', '14:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '12:00', NULL,
		'[["Sillas Tiffany",80],["Mesas Redondas",6],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",6]]'),
	(1032, NULL, '901334578-7', 'CONFIRMED', '2026-10-17', 'villa-fernanda', 2, 8, 250000, 200000,
		'2026-10-16', 'EXTERNAL_CARRIER', '10:00', '15387620', '2026-10-18', 'EXTERNAL_CARRIER', '08:00', '98552017',
		'[["Sillas Tiffany",150],["Mesas Redondas",12],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",12],["Copas para Vino Tinto",150],["Quinciañero",10]]'),
	(1033, NULL, '@C5VB0PZT', 'CONFIRMED', '2026-10-17', 'estadio', 1, 0, 60000, 50000,
		'2026-10-16', 'COMPANY_DELIVERY', '16:00', NULL, '2026-10-17', 'COMPANY_PICKUP', '18:00', NULL,
		'[["Sillas Tiffany",20],["Copas para Vino Tinto",20]]'),
	(1034, NULL, '890904123-7', 'CONFIRMED', '2026-10-16', 'colegio', 1, 0, 40000, 0,
		'2026-10-16', 'COMPANY_DELIVERY', '08:00', NULL, '2026-10-17', 'CLIENT_RETURN', NULL, NULL,
		'[["Sillas Tiffany",60]]'),
	(1035, NULL, '@2RXF6HMB', 'CONFIRMED', '2026-10-17', 'sabaneta', 1, 0, 60000, 50000,
		'2026-10-17', 'COMPANY_DELIVERY', '08:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '17:00', NULL,
		'[["Sillas Tiffany",40],["Platos Cuadrados Fuerte Grande",40],["Tenedores Grandes",40],["Copas para Vino Tinto",40]]'),
	(1036, NULL, '@4MZT7QJD', 'CONFIRMED', '2026-10-18', 'las-palmas', 1, 0, 0, 0,
		'2026-10-17', 'CLIENT_PICKUP', '10:00', NULL, '2026-10-18', 'CLIENT_RETURN', NULL, NULL,
		'[["Sillas Tiffany",30],["Manteles para Mesas Cuadradas — Verde antioquia",3]]'),
	(1037, NULL, '42889016', 'CONFIRMED', '2026-10-17', 'chuscal', 1, 0, 150000, 100000,
		'2026-10-17', 'COMPANY_DELIVERY', '11:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '16:00', NULL,
		'[["Sillas Tiffany",60],["Mesas Redondas",6],["Samovares 12 Litros",2]]'),
	(1038, NULL, '@8KDN4TWR', 'CANCELLED', '2026-10-17', 'salon-laureles', 1, 0, 60000, 50000,
		'2026-10-17', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",50],["Copas para Vino Tinto",50]]'),
	(1039, NULL, '1036452118', 'CANCELLED', '2026-10-17', 'torre-verde', 1, 0, 220000, 100000,
		'2026-10-17', 'EXTERNAL_CARRIER', '13:00', '98552017', '2026-10-18', 'EXTERNAL_CARRIER', '15:00', '98552017',
		'[["Sillas Tiffany",150],["Copas para Vino Tinto",150]]'),
	(1040, NULL, '1152203874', 'CONFIRMED', '2026-10-18', 'rodeo', 1, 0, 80000, 50000,
		'2026-10-18', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '19:00', NULL,
		'[["Sillas Tiffany",40],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",4]]'),
	(1041, NULL, '901334578-7', 'CONFIRMED', '2026-10-18', 'villa-fernanda', 1, 0, 220000, 100000,
		'2026-10-18', 'COMPANY_DELIVERY', '10:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '20:00', NULL,
		'[["Sillas Tiffany",100],["Mesas Redondas",10],["Copas para Vino Tinto",100]]'),
	(1042, NULL, '@C5VB0PZT', 'CONFIRMED', '2026-10-18', 'estadio', 1, 0, 0, 0,
		'2026-10-18', 'CLIENT_PICKUP', '11:00', NULL, '2026-10-18', 'CLIENT_RETURN', NULL, NULL,
		'[["Sillas Tiffany",16],["Copas para Vino Tinto",16]]'),
	(1052, NULL, '@9TNB5WQE', 'CONFIRMED', '2026-10-17', 'laureles', 1, 0, 60000, 50000,
		'2026-10-16', 'COMPANY_DELIVERY', '15:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Copas para Vino Tinto",40],["Platos Cuadrados Fuerte Grande",40],["Tenedores Grandes",40]]'),
	(1053, NULL, '1040338912', 'CONFIRMED', '2026-10-18', 'estadio', 1, 0, 60000, 50000,
		'2026-10-17', 'COMPANY_DELIVERY', '10:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '18:00', NULL,
		'[["Copas para Vino Tinto",30],["Manteles para Mesas Cuadradas — Verde antioquia",3]]'),
	(1060, NULL, '890903939-5', 'COMPLETED', '2026-10-06', 'colegio', 1, 0, 120000, 0,
		'2026-10-05', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-07', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",200],["Mesas Redondas",20]]'),
	(1061, NULL, '890903939-5', 'COMPLETED', '2026-10-09', 'colegio', 1, 0, 80000, 0,
		'2026-10-08', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-10', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",120],["Mesas Redondas",10]]'),
	(1072, NULL, '890903939-5', 'COMPLETED', '2026-10-11', 'colegio', 1, 0, 100000, 0,
		'2026-10-10', 'COMPANY_DELIVERY', '14:00', NULL, '2026-10-13', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",80],["Mesas Redondas",5]]'),
	(1073, NULL, '890903939-5', 'CANCELLED', '2026-10-17', 'colegio', 1, 0, 80000, 0,
		'2026-10-16', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",100],["Mesas Redondas",10]]'),
	(1074, NULL, '890903939-5', 'CONFIRMED', '2026-10-16', 'colegio', 1, 0, 80000, 0,
		'2026-10-15', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-17', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Sillas Tiffany",150],["Mesas Redondas",15]]'),
	(1075, NULL, '@9TNB5WQE', 'CONFIRMED', '2026-10-17', 'laureles', 2, 0, 60000, 50000,
		'2026-10-16', 'COMPANY_DELIVERY', '09:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '10:00', NULL,
		'[["Tenedores Grandes",40],["Tablones",4],["Mesas Cuadradas",6],["Mesas Redondas",8],["Sillas plásticas para Adultos",60],["Sillas para Niños",10],["Sobremanteles 150cm X 150cm para mesas redondas y tablones",8],["Platos Base Acero Inoxidable",30],["Platos Base Mimbre (Redondo)",20],["Platos Redondos Base",40],["Platos Cuadrados Base",40],["Platos para Mantequilla",40],["Pocilletas",30],["Pocillos para café",30],["Bandejas de Cristal",6],["Samovares de 13 litros",2],["Bowl grande",1],["Cucharón grande",2],["Cuchara de Gin Tonic",30],["Vaso pequeño para gaseosa o jugo",40]]'),
	(1076, NULL, '1040338912', 'CONFIRMED', '2026-10-18', 'estadio', 1, 0, 80000, 100000,
		'2026-10-17', 'COMPANY_DELIVERY', '10:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '18:00', NULL,
		'[["Tenedores Grandes",40],["Tablones",4],["Mesas Cuadradas",6],["Mesas Redondas",8],["Sillas plásticas para Adultos",60],["Sillas para Niños",10],["Sobremanteles 150cm X 150cm para mesas redondas y tablones",8],["Platos Base Acero Inoxidable",30],["Platos Base Mimbre (Redondo)",20],["Platos Redondos Base",40],["Platos Cuadrados Base",40],["Platos para Mantequilla",40],["Pocilletas",30],["Pocillos para café",30],["Bandejas de Cristal",6],["Samovares de 13 litros",2],["Bowl grande",1],["Cucharón grande",2],["Cuchara de Gin Tonic",30],["Vaso pequeño para gaseosa o jugo",40],["Platos Cuadrados Fuerte Grande",20],["Samovares 12 Litros",1],["Quinciañero",2],["Copas para Vino Tinto",60],["Forros para Sillas en Spandex",60],["Cuchara Medidora",6],["Soporte para tortas metálico mediano",1],["Soporte para Torta Metalico Pequeño",1],["Base giratoria para torta",1],["Cucharón pequeño",4]]'),
	(1077, NULL, '@4MZT7QJD', 'CONFIRMED', '2026-10-17', 'chuscal', 2, 0, 120000, 150000,
		'2026-10-16', 'COMPANY_DELIVERY', '08:00', NULL, '2026-10-18', 'COMPANY_PICKUP', '12:00', NULL,
		'[["Tenedores Grandes",1],["Tablones",8],["Mesas Cuadradas",15],["Mesas Redondas",22],["Sillas plásticas para Adultos",29],["Sillas para Niños",36],["Sobremanteles 150cm X 150cm para mesas redondas y tablones",3],["Platos Base Acero Inoxidable",10],["Platos Base Mimbre (Redondo)",17],["Platos Redondos Base",24],["Platos Cuadrados Base",31],["Platos para Mantequilla",38],["Pocilletas",5],["Platos para Pocillos",12],["Pocillos para café",19],["Bandejas de Cristal",26],["Almendreras",33],["Vasos Roqueros",40],["Vaso Cervecero",7],["Vasos para Agua",14],["Copas para Agua",21],["Copas para Vino Blanco",28],["Copas para Vino Tinto",35],["Copas de Jerez",2],["Copas de Coctel",9],["Copas para Champaña",16],["Copas de Aguardiente",23],["Copas para Helado",30],["Copas de Margarita",37],["Copas para Salpicón",4],["Decanter",11],["Cuchara Grande",18],["Cuchillos",25],["Palitas para Mantequilla",32],["Pinzas para Servir",39],["Cucharas para Servir",6],["Tapa Platos (Redondo)",13],["Jarras en Acero",20],["Hieleras en Acero con Pinza",27],["Quinciañero",34],["Baúl para Regalos",1],["Ceniceros de vidrio",8],["Cafeteras en Porcelana",15],["Tablones para Niños",22],["Platos Cuadrados Postre",29],["Platos Redondos Entrada",36],["Platos Redondos Postre",3],["Platos Redondos Hondos",10],["Azucareras de Porcelana",17],["Copas de Tequila",24]]')
),
priced AS (
	SELECT sample.*, (
		SELECT json_group_array(json(line)) FROM (
			SELECT json_object('product_id', products.id, 'name', products.name, 'qty', line.value ->> 1,
				'list_price', products.rental_price, 'unit_price', products.rental_price,
				'line_total', (line.value ->> 1) * products.rental_price * sample.rental_days) AS line
			FROM json_each(sample.lines) AS line JOIN products ON products.name = line.value ->> 0
			ORDER BY line.key
		)
	) AS order_items
	FROM sample
),
summed AS (
	SELECT priced.*, (SELECT sum(value ->> 'line_total') FROM json_each(order_items)) AS items_total
	FROM priced
),
-- The discount's pesos as calculateOrderTotals works them out: the percentage of the items, half-up.
totalled AS (
	SELECT summed.*, (summed.items_total * summed.discount_percent + 50) / 100 AS discount
	FROM summed
)
INSERT INTO orders (id, public_token, client_id, status, event_date, delivery_date, pickup_date, rental_days, client_attributes, delivery_attributes, pickup_attributes, order_items, items_total, transport_cost, order_total, deposit_amount, attributes, receivable_id, created_at, created_by, updated_at, updated_by)
SELECT
	totalled.id, coalesce(totalled.token, printf('o%012d', totalled.id)), contacts.id, totalled.status,
	totalled.event_date, totalled.delivery_date, totalled.pickup_date, totalled.rental_days,
	json_object('name', contacts.full_name, 'phone', contacts.phone, 'whatsapp', contacts.whatsapp),
	json_object('method', totalled.delivery_method, 'time', totalled.delivery_time,
		'address_1', iif('CLIENT_PICKUP' = totalled.delivery_method, 'Calle 38a #79-18, Medellín, Colombia', venues.address_1),
		'address_2', iif('CLIENT_PICKUP' = totalled.delivery_method, NULL, venues.address_2),
		'carrier', json((SELECT json_object('id', id, 'name', full_name, 'phone', phone, 'whatsapp', whatsapp) FROM contacts WHERE document_id = totalled.delivery_carrier))),
	json_object('method', totalled.pickup_method, 'time', totalled.pickup_time,
		'address_1', iif('CLIENT_RETURN' = totalled.pickup_method, 'Calle 38a #79-18, Medellín, Colombia', venues.address_1),
		'address_2', iif('CLIENT_RETURN' = totalled.pickup_method, NULL, venues.address_2),
		'carrier', json((SELECT json_object('id', id, 'name', full_name, 'phone', phone, 'whatsapp', whatsapp) FROM contacts WHERE document_id = totalled.pickup_carrier))),
	totalled.order_items, totalled.items_total, totalled.transport_cost,
	totalled.items_total - totalled.discount + totalled.transport_cost, totalled.deposit_amount,
	-- Patched onto '{}', the NULL keys are left out: no discount.
	json_patch('{}', json_object(
		'discount_percent', nullif(totalled.discount_percent, 0), 'discount', nullif(totalled.discount, 0))),
	CASE WHEN totalled.id IN (1060, 1061) THEN 4794 WHEN 1073 = totalled.id THEN 4795
		WHEN 1074 = totalled.id THEN 4796 END,
	unixepoch(), 'system', unixepoch(), 'system'
FROM totalled
JOIN contacts ON contacts.document_id = totalled.document_id
JOIN venues ON venues.venue = totalled.venue
WHERE true -- SQLite reads ON CONFLICT after a SELECT only past a WHERE
ON CONFLICT (id) DO NOTHING;

-- What the team must know about some orders: their notas, one each, signed by system; one whose order
-- and text exist is skipped.
INSERT INTO notes (entity_type, entity_id, body, created_at, created_by, updated_at, updated_by)
SELECT 'ORDER', sample.column1, sample.column2, unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	(1003, 'Montar antes de las 5 p.m.: el salón cierra el portón a las 6.'),
	(1006, 'En la finca no hay señal: llamar desde el puente.'),
	(1007, 'Día de la familia. Entregar en portería a la coordinadora.'),
	(1017, 'Primera comunión el sábado y almuerzo familiar el miércoles: se quedan toda la semana.'),
	(1034, 'Devuelven ellos mismos en la camioneta del colegio.'),
	(1043, 'Entrar por el portón de servicio. Llamar 30 minutos antes de llegar.'),
	(1047, 'Montaje en la terraza del salón.'),
	(1051, 'Recoge en camioneta propia.'),
	(1075, 'Pedido de prueba con 20 productos distintos, para revisar las impresiones.'),
	(1076, 'Pedido de prueba con 30 productos distintos, para revisar las impresiones.'),
	(1077, 'Pedido de prueba con 50 productos distintos, para revisar las impresiones.')
) AS sample
WHERE NOT EXISTS (
	SELECT 1 FROM notes WHERE entity_type = 'ORDER' AND entity_id = sample.column1 AND body = sample.column2
)
ORDER BY sample.column1;

-- Counts only pending or rejected: an approved or reversed one needs the events rows reversalBlock
-- and the suggested list are ordered by, so one is approved in the app to try them. #1 and #2 share
-- the Tiffany chairs, so each warns of the other; #2's glasses were counted against 905, no longer
-- their 900, so the item reads «Desactualizado». Explicit ids, so a second run finds them.
INSERT INTO inventory_counts (id, status, inventory_items, review_note, reviewed_by, reviewed_at, created_at, created_by, updated_at, updated_by)
VALUES
	(1, 'PENDING_APPROVAL',
		json_array(
			json_object('product_id', (SELECT id FROM products WHERE name = 'Sillas Tiffany'), 'name', 'Sillas Tiffany', 'system_qty', 800, 'counted_qty', 796),
			json_object('product_id', (SELECT id FROM products WHERE name = 'Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino'), 'name', 'Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino', 'system_qty', 56, 'counted_qty', 55)
		),
		NULL, NULL, NULL, unixepoch(), 'system', unixepoch(), 'system'),
	(2, 'PENDING_APPROVAL',
		json_array(
			json_object('product_id', (SELECT id FROM products WHERE name = 'Sillas Tiffany'), 'name', 'Sillas Tiffany', 'system_qty', 800, 'counted_qty', 795),
			json_object('product_id', (SELECT id FROM products WHERE name = 'Copas para Vino Tinto'), 'name', 'Copas para Vino Tinto', 'system_qty', 905, 'counted_qty', 897)
		),
		NULL, NULL, NULL, unixepoch(), 'system', unixepoch(), 'system'),
	(3, 'REJECTED',
		json_array(
			json_object('product_id', (SELECT id FROM products WHERE name = 'Samovares 12 Litros'), 'name', 'Samovares 12 Litros', 'system_qty', 18, 'counted_qty', 15)
		),
		'Faltó contar los de la bodega 2: hay que contar otra vez.', 'gerente', unixepoch(), unixepoch(), 'system', unixepoch(), 'system')
ON CONFLICT (id) DO NOTHING;

-- Every concept but PAYROLL: no settlement is paid. #1043 is paid $500.000 of $1.976.640, owes
-- $1.476.640 and holds a $200.000 deposit; #1051 pays its carrier; four more orders: an advance on
-- #1035, #1009 paid in two, #1012 paid with its deposit given back, #1004 cancelled and refunded.
-- October's standalone ones include an expense typed as $850.000, its offset and the right one.
-- Nº 4794 has no payment: a cuenta de cobro is paid once and in full, so it's left to try it. Nº
-- 4795 was paid in full by transfer before #1073 was cancelled: the client's credit. A cuenta takes
-- no payment of its own: its payment is one INSTALLMENT per order with a Saldo (here #1073 alone),
-- each carrying the cuenta and the payment's shared key. #1074's advance, paid on the order before
-- it was billed, counts as paid on Nº 4796.
-- The cash the conductor (Luis) and the representante (Natalia) took in the field is on their
-- tabs, `holder_employee_id`, the last column a document; the rest was taken at the drawer.
-- Natalia took two cash deposits in December: they're in her envelope with the rest of her cash.
-- #1025's was then refunded by transfer from the bank; #1027's is still to give back.
-- `receipt_number` per sign as the cash service's INSERT works it out, each sign's highest plus one,
-- here in id order; explicit ids, so a second run finds them and `reverses_id` can name its original.
INSERT INTO cash_movements (id, concept, payment_method, amount, movement_date, entity_type, entity_id, payee, attributes, reverses_id, receipt_number, created_at, created_by, updated_at, updated_by)
SELECT column1, column2, column3, column4, column5, column6, column7, column8,
	CASE WHEN column11 IS NULL THEN column9 ELSE json_set(column9, '$.holder_employee_id',
		(SELECT employees.id FROM employees JOIN contacts ON contacts.id = employees.contact_id WHERE contacts.document_id = column11)) END,
	column10,
	(SELECT coalesce(max(receipt_number), 0) FROM cash_movements WHERE (amount > 0) = (sample.column4 > 0))
		+ row_number() OVER (PARTITION BY column4 > 0 ORDER BY column1),
	unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	(1, 'INSTALLMENT', 'TRANSFER', 300000, '2026-09-22', 'ORDER', 1043, 'Luz Marina Restrepo', '{"bank_account":"Bancolombia"}', NULL, NULL),
	(2, 'INSTALLMENT', 'CASH', 200000, '2026-10-13', 'ORDER', 1043, 'Luz Marina Restrepo', '{}', NULL, '71698342'),
	(3, 'SECURITY_DEPOSIT', 'CASH', 200000, '2026-10-13', 'ORDER', 1043, 'Luz Marina Restrepo', '{}', NULL, '71698342'),
	(4, 'CARRIER_PAYMENT', 'TRANSFER', -50000, '2026-10-13', 'ORDER', 1051, 'Wilson Muñoz', '{"bank_account":"Nequi 311 908 5512"}', NULL, NULL),
	(5, 'INSTALLMENT', 'CASH', 100000, '2026-10-08', 'ORDER', 1035, 'Juan Camilo Arbeláez', '{}', NULL, '1037598420'),
	(6, 'INSTALLMENT', 'TRANSFER', 400000, '2026-10-02', 'ORDER', 1009, 'Carolina Gómez Vélez', '{"bank_account":"Davivienda"}', NULL, NULL),
	(7, 'INSTALLMENT', 'CASH', 881200, '2026-10-09', 'ORDER', 1009, 'Carolina Gómez Vélez', '{}', NULL, '71698342'),
	(8, 'INSTALLMENT', 'CASH', 399200, '2026-10-10', 'ORDER', 1012, 'Luz Marina Restrepo', '{}', NULL, '71698342'),
	(9, 'SECURITY_DEPOSIT', 'CASH', 50000, '2026-10-10', 'ORDER', 1012, 'Luz Marina Restrepo', '{}', NULL, '71698342'),
	(10, 'DEPOSIT_REFUND', 'CASH', -50000, '2026-10-13', 'ORDER', 1012, 'Luz Marina Restrepo', '{}', NULL, '71698342'),
	(11, 'INSTALLMENT', 'TRANSFER', 100000, '2026-09-25', 'ORDER', 1004, 'Emily Carter', '{"bank_account":"Bancolombia"}', NULL, NULL),
	(12, 'INSTALLMENT_REFUND', 'TRANSFER', -100000, '2026-10-01', 'ORDER', 1004, 'Emily Carter', '{"bank_account":"Bancolombia ahorros 031-552210-88"}', NULL, NULL),
	(13, 'OTHER_INCOME', 'CASH', 120000, '2026-10-05', NULL, NULL, 'Chatarrería El Progreso', '{"description":"Venta de sillas plásticas dadas de baja"}', NULL, '1037598420'),
	(14, 'OTHER_EXPENSE', 'CASH', -850000, '2026-10-08', NULL, NULL, 'Ferretería Laureles', '{"description":"Bombillos y extensiones para la bodega"}', NULL, '1037598420'),
	(15, 'OTHER_EXPENSE', 'CASH', 850000, '2026-10-08', NULL, NULL, 'Ferretería Laureles', '{"description":"Bombillos y extensiones para la bodega"}', 14, '1037598420'),
	(16, 'OTHER_EXPENSE', 'CASH', -85000, '2026-10-08', NULL, NULL, 'Ferretería Laureles', '{"description":"Bombillos y extensiones para la bodega"}', NULL, '1037598420'),
	(17, 'OTHER_EXPENSE', 'TRANSFER', -320000, '2026-10-20', NULL, NULL, 'EPM', '{"description":"Servicios públicos de la bodega, septiembre","bank_account":"Convenio EPM 0045821"}', NULL, NULL),
	(18, 'INSTALLMENT', 'TRANSFER', 770000, '2026-10-12', 'ORDER', 1073, 'Postobón S.A.', '{"bank_account":"Bancolombia","receivable_id":4795,"receivable_payment":"sample-4795-1"}', NULL, NULL),
	(19, 'INSTALLMENT', 'TRANSFER', 300000, '2026-10-13', 'ORDER', 1074, 'Postobón S.A.', '{"bank_account":"Bancolombia"}', NULL, NULL),
	(20, 'SECURITY_DEPOSIT', 'CASH', 50000, '2026-12-07', 'ORDER', 1025, 'Carolina Gómez Vélez', '{}', NULL, '1037598420'),
	(21, 'DEPOSIT_REFUND', 'TRANSFER', -50000, '2026-12-08', 'ORDER', 1025, 'Carolina Gómez Vélez', '{"bank_account":"Davivienda ahorros 4588-2231-07"}', NULL, NULL),
	(22, 'SECURITY_DEPOSIT', 'CASH', 50000, '2026-12-08', 'ORDER', 1027, 'Diana Zuluaga', '{}', NULL, '1037598420')
) AS sample
WHERE NOT EXISTS (SELECT 1 FROM cash_movements WHERE cash_movements.id = sample.column1)
ORDER BY column1;

-- The corrected expense's remark is its nota, signed by system; a second run finds it.
INSERT INTO notes (entity_type, entity_id, body, created_at, created_by, updated_at, updated_by)
SELECT 'CASH_MOVEMENT', 15, 'El valor era $85.000', unixepoch(), 'system', unixepoch(), 'system'
WHERE NOT EXISTS (SELECT 1 FROM notes WHERE entity_type = 'CASH_MOVEMENT' AND entity_id = 15);

-- Twenty-two entregas from Friday 9 to Thursday 15 October, two pages in a month's range: Luis hands
-- his tab to Gloria, the manager (the drawer), or to Natalia, who passes hers on; one, before receivers
-- were named, has none, so it reads «Caja». #1043's deposit rides two of them, Luis → Natalia →
-- Gloria, as entregas did before one envelope per person: each gives its deposits along with its cash.
-- Luis keeps $120.400 and Natalia $60.000 of October's cash. Givers and receivers are looked up by
-- document; explicit ids, so a second run finds them.
INSERT INTO cash_handovers (id, employee_id, amount, handover_date, note, attributes, created_at, created_by, updated_at, updated_by)
SELECT column1,
	(SELECT employees.id FROM employees JOIN contacts ON contacts.id = employees.contact_id WHERE contacts.document_id = column2),
	column4, column5, column6,
	-- An entrega to the drawer names no receiver.
	CASE WHEN column3 IS NULL THEN json_object('deposits', json(coalesce(column7, '[]')))
	ELSE json_object(
		'receiver_employee_id', (SELECT employees.id FROM employees JOIN contacts ON contacts.id = employees.contact_id WHERE contacts.document_id = column3),
		'deposits', json(coalesce(column7, '[]'))) END,
	unixepoch(), 'system', unixepoch(), 'system'
FROM (VALUES
	(1, '71698342', '43562781', 100000, '2026-10-09', NULL, NULL),
	(2, '71698342', '1037598420', 200000, '2026-10-09', 'Para pagar el transporte de mañana', NULL),
	(3, '71698342', '43562781', 100000, '2026-10-09', NULL, NULL),
	(4, '71698342', '43562781', 150000, '2026-10-10', NULL, NULL),
	(5, '1037598420', '43562781', 150000, '2026-10-10', NULL, NULL),
	(6, '71698342', '43562781', 120000, '2026-10-10', NULL, NULL),
	(7, '71698342', '1037598420', 80000, '2026-10-10', NULL, NULL),
	(8, '71698342', NULL, 50000, '2026-10-10', NULL, NULL),
	(9, '71698342', '43562781', 90000, '2026-10-11', NULL, NULL),
	(10, '1037598420', '43562781', 100000, '2026-10-11', NULL, NULL),
	(11, '71698342', '43562781', 60000, '2026-10-11', NULL, NULL),
	(12, '71698342', '43562781', 40000, '2026-10-11', NULL, NULL),
	(13, '71698342', '43562781', 70000, '2026-10-12', 'Festivo: se lo recibió en la casa', NULL),
	(14, '71698342', '43562781', 50000, '2026-10-12', NULL, NULL),
	(15, '71698342', '43562781', 100000, '2026-10-13', NULL, NULL),
	(16, '71698342', '1037598420', 0, '2026-10-13', 'Depósito de Luz Marina, se devuelve al recoger', '[{"order_id":1043,"amount":200000}]'),
	(17, '1037598420', '43562781', 60000, '2026-10-13', NULL, NULL),
	(18, '71698342', '43562781', 80000, '2026-10-13', NULL, NULL),
	(19, '71698342', '43562781', 40000, '2026-10-14', NULL, NULL),
	(20, '1037598420', '43562781', 0, '2026-10-14', NULL, '[{"order_id":1043,"amount":200000}]'),
	(21, '71698342', '43562781', 30000, '2026-10-14', NULL, NULL),
	(22, '1037598420', '43562781', 45000, '2026-10-15', 'Lo que sobró de la ferretería', NULL)
) AS sample
WHERE NOT EXISTS (SELECT 1 FROM cash_handovers WHERE cash_handovers.id = sample.column1)
ORDER BY column1;

-- Postobón's #1, open until 31 December 2027, to convert and print; its #2, expired, with no event
-- date, transport «por acordar», a negotiated table and the retired «Silla Rimax», for the conversion
-- warning, the empty transport on the order form and «Duplicar» repricing and leaving a product out;
-- #3, #1043's lines and terms, converted into it; #4 to #6, the lines of #1075, #1076 and #1077 (20,
-- 30 and 50 products) as open quotes, to see how a long one prints. Each line is `[name, qty]` priced
-- from the catalog with the formula, or `[name, qty, unit_price]` when the price was negotiated. created_at
-- is fixed, not unixepoch(): it's the date the quote prints, and «Válida hasta» counts from it. Each
-- has its own fixed token, so «Su cotización» opens at /mi-cotizacion/q000000000001.
WITH sample (id, document_id, order_id, event_date, valid_until, rental_days, discount_percent, transport_cost, lines, attributes, created_at) AS (VALUES
	(1, '890903939-5', NULL, '2026-12-12', '2027-12-31', 1, 10, 250000,
		'[["Sillas Tiffany",200],["Mesas Redondas",20],["Manteles para Mesas Redondas de 1.20 diámetro — Blanco lino",20],["Copas para Vino Tinto",200],["Samovares 12 Litros",4]]',
		'{"address_1":"Hacienda Fizebad, km 38 vía Las Palmas","address_2":"Salón principal","observations":"Montaje desde las 7:00 a.m. Ingreso de vehículos por la portería 2."}',
		'2026-10-14 15:00:00'),
	(2, '890903939-5', NULL, NULL, '2026-10-10', 2, 0, NULL,
		'[["Silla Rimax",150],["Mesas Redondas",15,8000],["Platos Cuadrados Fuerte Grande",150],["Tenedores Grandes",150]]',
		'{"observations":"Llevar a la portería 3; preguntar por Juliana Ríos."}',
		'2026-09-10 14:00:00'),
	(3, '1036452118', 1043, '2026-10-17', '2026-10-15', 2, 5, 180000,
		'[["Sillas Tiffany",120],["Mesas Redondas",12],["Copas para Vino Tinto",120]]',
		'{"address_1":"Cra 43A #18-95, El Poblado","address_2":"Salón Social Torre Verde, piso 2"}',
		'2026-09-15 21:00:00'),
	(4, '@9TNB5WQE', NULL, '2026-10-17', '2026-12-31', 2, 0, 60000,
		'[["Tenedores Grandes",40],["Tablones",4],["Mesas Cuadradas",6],["Mesas Redondas",8],["Sillas plásticas para Adultos",60],["Sillas para Niños",10],["Sobremanteles 150cm X 150cm para mesas redondas y tablones",8],["Platos Base Acero Inoxidable",30],["Platos Base Mimbre (Redondo)",20],["Platos Redondos Base",40],["Platos Cuadrados Base",40],["Platos para Mantequilla",40],["Pocilletas",30],["Pocillos para café",30],["Bandejas de Cristal",6],["Samovares de 13 litros",2],["Bowl grande",1],["Cucharón grande",2],["Cuchara de Gin Tonic",30],["Vaso pequeño para gaseosa o jugo",40]]',
		'{"observations":"Cotización de prueba con 20 productos distintos, para revisar las impresiones."}',
		'2026-10-10 10:00:00'),
	(5, '1040338912', NULL, '2026-10-18', '2026-12-31', 1, 0, 80000,
		'[["Tenedores Grandes",40],["Tablones",4],["Mesas Cuadradas",6],["Mesas Redondas",8],["Sillas plásticas para Adultos",60],["Sillas para Niños",10],["Sobremanteles 150cm X 150cm para mesas redondas y tablones",8],["Platos Base Acero Inoxidable",30],["Platos Base Mimbre (Redondo)",20],["Platos Redondos Base",40],["Platos Cuadrados Base",40],["Platos para Mantequilla",40],["Pocilletas",30],["Pocillos para café",30],["Bandejas de Cristal",6],["Samovares de 13 litros",2],["Bowl grande",1],["Cucharón grande",2],["Cuchara de Gin Tonic",30],["Vaso pequeño para gaseosa o jugo",40],["Platos Cuadrados Fuerte Grande",20],["Samovares 12 Litros",1],["Quinciañero",2],["Copas para Vino Tinto",60],["Forros para Sillas en Spandex",60],["Cuchara Medidora",6],["Soporte para tortas metálico mediano",1],["Soporte para Torta Metalico Pequeño",1],["Base giratoria para torta",1],["Cucharón pequeño",4]]',
		'{"observations":"Cotización de prueba con 30 productos distintos, para revisar las impresiones."}',
		'2026-10-10 10:00:00'),
	(6, '@4MZT7QJD', NULL, '2026-10-17', '2026-12-31', 2, 0, 120000,
		'[["Tenedores Grandes",1],["Tablones",8],["Mesas Cuadradas",15],["Mesas Redondas",22],["Sillas plásticas para Adultos",29],["Sillas para Niños",36],["Sobremanteles 150cm X 150cm para mesas redondas y tablones",3],["Platos Base Acero Inoxidable",10],["Platos Base Mimbre (Redondo)",17],["Platos Redondos Base",24],["Platos Cuadrados Base",31],["Platos para Mantequilla",38],["Pocilletas",5],["Platos para Pocillos",12],["Pocillos para café",19],["Bandejas de Cristal",26],["Almendreras",33],["Vasos Roqueros",40],["Vaso Cervecero",7],["Vasos para Agua",14],["Copas para Agua",21],["Copas para Vino Blanco",28],["Copas para Vino Tinto",35],["Copas de Jerez",2],["Copas de Coctel",9],["Copas para Champaña",16],["Copas de Aguardiente",23],["Copas para Helado",30],["Copas de Margarita",37],["Copas para Salpicón",4],["Decanter",11],["Cuchara Grande",18],["Cuchillos",25],["Palitas para Mantequilla",32],["Pinzas para Servir",39],["Cucharas para Servir",6],["Tapa Platos (Redondo)",13],["Jarras en Acero",20],["Hieleras en Acero con Pinza",27],["Quinciañero",34],["Baúl para Regalos",1],["Ceniceros de vidrio",8],["Cafeteras en Porcelana",15],["Tablones para Niños",22],["Platos Cuadrados Postre",29],["Platos Redondos Entrada",36],["Platos Redondos Postre",3],["Platos Redondos Hondos",10],["Azucareras de Porcelana",17],["Copas de Tequila",24]]',
		'{"observations":"Cotización de prueba con 50 productos distintos, para revisar las impresiones."}',
		'2026-10-10 10:00:00')
),
priced AS (
	SELECT sample.*, (
		SELECT json_group_array(json(line)) FROM (
			SELECT json_object('product_id', products.id, 'name', products.name, 'qty', line.value ->> 1,
				'list_price', products.rental_price, 'unit_price', coalesce(line.value ->> 2, products.rental_price),
				'line_total', (line.value ->> 1) * coalesce(line.value ->> 2, products.rental_price) * sample.rental_days) AS line
			FROM json_each(sample.lines) AS line JOIN products ON products.name = line.value ->> 0
			ORDER BY line.key
		)
	) AS quote_items
	FROM sample
),
summed AS (
	SELECT priced.*, (SELECT sum(value ->> 'line_total') FROM json_each(quote_items)) AS items_total
	FROM priced
),
totalled AS (
	SELECT summed.*, (summed.items_total * summed.discount_percent + 50) / 100 AS discount
	FROM summed
)
INSERT INTO quotes (id, public_token, client_id, order_id, event_date, valid_until, rental_days, client_attributes, quote_items, items_total, transport_cost, quote_total, attributes, created_at, created_by, updated_at, updated_by)
SELECT
	totalled.id, printf('q%012d', totalled.id), contacts.id, totalled.order_id, totalled.event_date, totalled.valid_until, totalled.rental_days,
	json_object('name', contacts.full_name, 'phone', contacts.phone, 'whatsapp', contacts.whatsapp),
	totalled.quote_items, totalled.items_total, totalled.transport_cost,
	totalled.items_total - totalled.discount + coalesce(totalled.transport_cost, 0),
	json_patch(totalled.attributes, json_object('discount_percent',
		nullif(totalled.discount_percent, 0), 'discount', nullif(totalled.discount, 0))),
	unixepoch(totalled.created_at), 'system', unixepoch(totalled.created_at), 'system'
FROM totalled
JOIN contacts ON contacts.document_id = totalled.document_id
WHERE true -- SQLite reads ON CONFLICT after a SELECT only past a WHERE
ON CONFLICT DO NOTHING;
