import type pg from 'pg';

/**
 * Development seed: two home service companies with realistic data.
 *
 *   npm run seed            seeds an empty database
 *   npm run seed -- --reset deletes all data first, then seeds
 *
 * Refuses to run when NODE_ENV is production.
 */

export const SEED_PASSWORD = 'Password123!';

export function assertSeedAllowed(nodeEnv: string | undefined): void {
  if (nodeEnv === 'production') {
    throw new Error('Refusing to seed: NODE_ENV is production.');
  }
}

type Status = 'new' | 'scheduled' | 'in_progress' | 'completed' | 'cancelled';

interface Person {
  firstName: string;
  lastName: string;
}

/** A person, a business, or a business with a contact person. */
type PersonOrBusiness = Partial<Person> & { businessName?: string };

interface CompanySeed {
  name: string;
  owner: Person & { email: string };
  employees: (Person & { email: string; phone: string; jobTitle: string })[];
  contractors: (Person & { businessName?: string; email: string; phone: string; trade: string; login?: boolean })[];
  customers: (PersonOrBusiness & {
    email: string;
    phone: string;
    address: [line1: string, city: string, state: string, postalCode: string];
    notes?: string;
    login?: boolean;
  })[];
  jobs: {
    title: string;
    description: string;
    status: Status;
    customer: number;
    contractor?: number;
    employee?: number;
    dayOffset?: number;
    hours?: number;
    amountCents?: number;
    notes?: { body: string; customer?: boolean; contractor?: boolean }[];
  }[];
}

const COMPANIES: CompanySeed[] = [
  {
    name: 'Brightline Plumbing & Heating',
    owner: { firstName: 'Dana', lastName: 'Whitfield', email: 'dana@brightlineplumbing.test' },
    employees: [
      { firstName: 'Marcus', lastName: 'Reyes', email: 'marcus@brightlineplumbing.test', phone: '512-555-0141', jobTitle: 'Lead Plumber' },
      { firstName: 'Priya', lastName: 'Natarajan', email: 'priya@brightlineplumbing.test', phone: '512-555-0142', jobTitle: 'Dispatcher' },
      { firstName: 'Tom', lastName: 'Baker', email: 'tom@brightlineplumbing.test', phone: '512-555-0143', jobTitle: 'Apprentice Plumber' },
    ],
    contractors: [
      { firstName: 'Wade', lastName: 'Turner', businessName: 'Hill Country HVAC', email: 'office@hillcountryhvac.test', phone: '512-555-0170', trade: 'HVAC', login: true },
      { firstName: 'Elena', lastName: 'Vargas', businessName: 'Lone Star Drywall', email: 'jobs@lonestardrywall.test', phone: '512-555-0171', trade: 'Drywall' },
      { firstName: 'Luis', lastName: 'Ramirez', businessName: 'Ramirez Excavation', email: 'luis@ramirezexcavation.test', phone: '512-555-0172', trade: 'Excavation' },
    ],
    customers: [
      { firstName: 'Olivia', lastName: 'Chen', email: 'olivia.chen@example.test', phone: '512-555-0101', address: ['1407 Barton Hills Dr', 'Austin', 'TX', '78704'], login: true },
      { firstName: 'James', lastName: 'Okafor', email: 'james.okafor@example.test', phone: '512-555-0102', address: ['8812 Spicewood Springs Rd', 'Austin', 'TX', '78759'], notes: 'Gate code 4410.' },
      { businessName: 'Sunrise Cafe', email: 'manager@sunrisecafe.test', phone: '512-555-0103', address: ['600 E 6th St', 'Austin', 'TX', '78701'], notes: 'Commercial account. Service before 7am only.' },
      { firstName: 'Rebecca', lastName: 'Lindqvist', email: 'rebecca.l@example.test', phone: '512-555-0104', address: ['3201 Windsor Rd', 'Austin', 'TX', '78703'] },
      { firstName: 'Carlos', lastName: 'Mendoza', email: 'cmendoza@example.test', phone: '512-555-0105', address: ['11500 Jollyville Rd', 'Austin', 'TX', '78759'] },
      { firstName: 'Grace', lastName: 'Park', email: 'grace.park@example.test', phone: '512-555-0106', address: ['2104 Kinney Ave', 'Austin', 'TX', '78704'], notes: 'Dog in backyard.' },
    ],
    jobs: [
      { title: 'Water heater replacement', description: 'Replace 50 gal gas water heater, haul away old unit.', status: 'completed', customer: 0, employee: 0, dayOffset: -12, hours: 4, amountCents: 185000 },
      { title: 'Kitchen sink leak', description: 'Slow leak under kitchen sink, likely P-trap.', status: 'completed', customer: 1, employee: 2, dayOffset: -6, hours: 1, amountCents: 22500 },
      { title: 'Grease trap service', description: 'Quarterly grease trap pump and inspection.', status: 'scheduled', customer: 2, employee: 0, dayOffset: 3, hours: 2, amountCents: 45000 },
      { title: 'Furnace not igniting', description: 'Customer reports no heat. Coordinate with HVAC partner.', status: 'in_progress', customer: 3, contractor: 0, employee: 0, dayOffset: 0, hours: 3, notes: [
        { body: 'Customer disputed the last invoice. Confirm the price before starting.' },
        { body: 'Igniter is on order and should arrive tomorrow morning.', customer: true, contractor: true },
        { body: 'Furnace is in the attic; bring the tall ladder.', contractor: true },
      ] },
      { title: 'Main sewer line repair', description: 'Root intrusion in main line, camera inspection done. Needs excavation.', status: 'scheduled', customer: 4, contractor: 2, employee: 0, dayOffset: 7, hours: 8, amountCents: 640000 },
      { title: 'Bathroom remodel rough-in', description: 'Move shower drain and supply lines; drywall patch after.', status: 'scheduled', customer: 5, contractor: 1, employee: 2, dayOffset: 10, hours: 6, amountCents: 320000 },
      { title: 'Annual furnace tune-up', description: 'Pre-winter inspection and filter change.', status: 'new', customer: 0, contractor: 0 },
      { title: 'Outdoor spigot replacement', description: 'Frost-free hose bib replacement, rear of house.', status: 'new', customer: 1 },
      { title: 'Toilet running constantly', description: 'Customer cancelled, fixed it themselves.', status: 'cancelled', customer: 5, dayOffset: -2, hours: 1 },
      { title: 'Low water pressure diagnosis', description: 'Whole-house low pressure, check PRV.', status: 'new', customer: 3, employee: 1 },
    ],
  },
  {
    name: 'Evergreen Electric Co.',
    owner: { firstName: 'Sam', lastName: 'Holloway', email: 'sam@evergreenelectric.test' },
    employees: [
      { firstName: 'Aisha', lastName: 'Thompson', email: 'aisha@evergreenelectric.test', phone: '503-555-0241', jobTitle: 'Master Electrician' },
      { firstName: 'Kevin', lastName: 'Doyle', email: 'kevin@evergreenelectric.test', phone: '503-555-0242', jobTitle: 'Journeyman Electrician' },
      { firstName: 'Mei', lastName: 'Tanaka', email: 'mei@evergreenelectric.test', phone: '503-555-0243', jobTitle: 'Office Manager' },
    ],
    contractors: [
      { firstName: 'Nora', lastName: 'Lindgren', businessName: 'Cascade Solar Installers', email: 'crew@cascadesolar.test', phone: '503-555-0270', trade: 'Solar', login: true },
      { firstName: 'Paul', lastName: 'Hendricks', businessName: 'Rose City Trenching', email: 'dispatch@rosecitytrenching.test', phone: '503-555-0271', trade: 'Trenching' },
      { firstName: 'Derek', lastName: 'Olsen', businessName: 'Willamette Roofing', email: 'info@willametteroofing.test', phone: '503-555-0272', trade: 'Roofing' },
    ],
    customers: [
      { firstName: 'Hannah', lastName: 'Becker', email: 'hannah.becker@example.test', phone: '503-555-0201', address: ['2235 NE Alberta St', 'Portland', 'OR', '97211'], login: true },
      { firstName: 'Daniel', lastName: 'Nguyen', email: 'daniel.nguyen@example.test', phone: '503-555-0202', address: ['4820 SE Division St', 'Portland', 'OR', '97206'] },
      { businessName: 'Pearl District Lofts HOA', email: 'board@pearllofts.test', phone: '503-555-0203', address: ['1200 NW Marshall St', 'Portland', 'OR', '97209'], notes: 'Contact property manager for access.' },
      { firstName: 'Fatima', lastName: 'Al-Sayed', email: 'fatima.as@example.test', phone: '503-555-0204', address: ['7015 N Interstate Ave', 'Portland', 'OR', '97217'] },
      { firstName: 'Ryan', lastName: 'Gallagher', email: 'ryan.g@example.test', phone: '503-555-0205', address: ['3340 SW Multnomah Blvd', 'Portland', 'OR', '97219'], notes: 'Prefers text messages.' },
      { firstName: 'Lucia', lastName: 'Romero', email: 'lucia.romero@example.test', phone: '503-555-0206', address: ['915 SE Hawthorne Blvd', 'Portland', 'OR', '97214'] },
    ],
    jobs: [
      { title: 'Panel upgrade to 200A', description: 'Replace 100A Federal Pacific panel with 200A service.', status: 'completed', customer: 0, employee: 0, dayOffset: -20, hours: 8, amountCents: 420000 },
      { title: 'EV charger install', description: 'Level 2 charger in garage, 60A circuit.', status: 'completed', customer: 1, employee: 1, dayOffset: -9, hours: 4, amountCents: 165000 },
      { title: 'Rooftop solar tie-in', description: 'Interconnect new 8kW array; roof work by partner.', status: 'in_progress', customer: 0, contractor: 0, employee: 0, dayOffset: 0, hours: 6, amountCents: 280000, notes: [
        { body: 'Watch the margin on this one; the partner quote came in high.' },
        { body: 'Power will be off for about two hours during the tie-in.', customer: true, contractor: true },
      ] },
      { title: 'Common area lighting retrofit', description: 'Convert hallway fixtures to LED, 3 floors.', status: 'scheduled', customer: 2, employee: 1, dayOffset: 5, hours: 8, amountCents: 960000 },
      { title: 'Detached garage subpanel', description: 'Trench and run feeder to detached garage.', status: 'scheduled', customer: 3, contractor: 1, employee: 1, dayOffset: 8, hours: 7, amountCents: 375000 },
      { title: 'Flickering lights diagnosis', description: 'Lights flicker when HVAC starts.', status: 'new', customer: 4, employee: 2 },
      { title: 'Attic fan wiring', description: 'Wire new attic fan; coordinate roof penetration.', status: 'new', customer: 5, contractor: 2 },
      { title: 'Outlet replacement', description: 'Replace 6 two-prong outlets with grounded GFCI where required.', status: 'scheduled', customer: 4, employee: 1, dayOffset: 2, hours: 3, amountCents: 54000 },
      { title: 'Hot tub circuit', description: 'Customer postponed indefinitely.', status: 'cancelled', customer: 1 },
      { title: 'Smoke detector hardwire', description: 'Interconnected hardwired smoke and CO detectors.', status: 'new', customer: 3 },
    ],
  },
];

async function insertId(db: pg.ClientBase, sql: string, params: unknown[]): Promise<string> {
  const { rows } = await db.query<{ id: string }>(sql, params);
  const row = rows[0];
  if (!row) throw new Error('Insert returned no row');
  return row.id;
}

function atHour(dayOffset: number, hour: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + dayOffset);
  d.setUTCHours(hour, 0, 0, 0);
  return d;
}

export interface SeedSummary {
  companies: { id: string; name: string; ownerEmail: string }[];
}

/** Inserts the seed data. Run inside a transaction. */
export async function seedDatabase(db: pg.ClientBase, passwordHash: string): Promise<SeedSummary> {
  const summary: SeedSummary = { companies: [] };

  for (const c of COMPANIES) {
    const companyId = await insertId(db, 'INSERT INTO companies (name) VALUES ($1) RETURNING id', [c.name]);
    const addUser = (email: string, p: PersonOrBusiness, role: string) =>
      insertId(
        db,
        `INSERT INTO users (company_id, email, password_hash, role, first_name, last_name, business_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [companyId, email, passwordHash, role, p.firstName, p.lastName, p.businessName],
      );

    const ownerId = await addUser(c.owner.email, c.owner, 'owner');

    const employeeIds: string[] = [];
    for (const e of c.employees) {
      const userId = await addUser(e.email, e, 'employee');
      employeeIds.push(
        await insertId(
          db,
          `INSERT INTO employees (company_id, user_id, first_name, last_name, phone, job_title)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [companyId, userId, e.firstName, e.lastName, e.phone, e.jobTitle],
        ),
      );
    }

    const contractorIds: string[] = [];
    for (const k of c.contractors) {
      const userId = k.login ? await addUser(k.email, k, 'contractor') : null;
      contractorIds.push(
        await insertId(
          db,
          `INSERT INTO contractors (company_id, user_id, first_name, last_name, business_name, email, phone, trade)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [companyId, userId, k.firstName, k.lastName, k.businessName, k.email, k.phone, k.trade],
        ),
      );
    }

    const customerIds: string[] = [];
    const customerAddresses: string[] = [];
    for (const cu of c.customers) {
      const userId = cu.login ? await addUser(cu.email, cu, 'customer') : null;
      const [line1, city, state, postal] = cu.address;
      customerIds.push(
        await insertId(
          db,
          `INSERT INTO customers
             (company_id, user_id, first_name, last_name, business_name, email, phone,
              address_line1, city, state, postal_code, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
          [
            companyId, userId, cu.firstName, cu.lastName, cu.businessName, cu.email, cu.phone,
            line1, city, state, postal, cu.notes ?? null,
          ],
        ),
      );
      customerAddresses.push(`${line1}, ${city}, ${state} ${postal}`);
    }

    // One customer has work done in more than one place.
    const [, city, state, postal] = c.customers[2]!.address;
    await db.query(
      `INSERT INTO customer_places
         (company_id, customer_id, name, address_line1, city, state, postal_code, contact_name, contact_phone, entry_note)
       VALUES ($1, $2, 'Storage building', '48 Depot Lane', $3, $4, $5, 'Lee Marsh', '503-555-0177', 'The gate code is 0000. Park on the street.'),
              ($1, $2, NULL, '210 Orchard Ave', $3, $4, $5, NULL, NULL, NULL)`,
      [companyId, customerIds[2], city, state, postal],
    );

    let invoiceNumber = 1000;
    for (const j of c.jobs) {
      const start = j.dayOffset !== undefined ? atHour(j.dayOffset, 15) : null;
      const end = start && j.hours ? new Date(start.getTime() + j.hours * 3_600_000) : null;
      const jobId = await insertId(
        db,
        `INSERT INTO jobs
           (company_id, customer_id, contractor_id, assigned_employee_id, title, description, status,
            scheduled_start, scheduled_end, service_address, amount_cents, completed_at, place_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
           (SELECT id FROM customer_places WHERE company_id = $1 AND customer_id = $2 AND is_main)) RETURNING id`,
        [
          companyId,
          customerIds[j.customer],
          j.contractor !== undefined ? contractorIds[j.contractor] : null,
          j.employee !== undefined ? employeeIds[j.employee] : null,
          j.title,
          j.description,
          j.status,
          start,
          end,
          customerAddresses[j.customer],
          j.amountCents ?? null,
          j.status === 'completed' ? end : null,
        ],
      );
      if (j.status === 'completed' && j.amountCents) {
        // The first is paid; the next is unpaid and past due.
        const paid = invoiceNumber++ === 1000;
        const invoiceId = await insertId(
          db,
          `INSERT INTO invoices
             (company_id, number, customer_id, job_id, status, issued_on, due_on,
              subtotal_cents, tax_cents, total_cents, paid_cents, sent_at, paid_at)
           VALUES ($1, $2, $3, $4, $5, $6::timestamptz::date, $6::timestamptz::date + 5, $7, 0, $7, $9, $6, $8) RETURNING id`,
          [companyId, invoiceNumber, customerIds[j.customer], jobId, paid ? 'paid' : 'sent', end, j.amountCents, paid ? end : null, paid ? j.amountCents : 0],
        );
        await db.query(
          `INSERT INTO invoice_items
             (company_id, invoice_id, position, description, quantity, unit_price_cents, amount_cents)
           VALUES ($1, $2, 1, $3, 1, $4, $4)`,
          [companyId, invoiceId, j.title, j.amountCents],
        );
        if (paid) {
          await db.query(
            `INSERT INTO invoice_payments (company_id, invoice_id, amount_cents, received_on, method, reference)
             VALUES ($1, $2, $3, $4::timestamptz::date, 'check', '1042')`,
            [companyId, invoiceId, j.amountCents, end],
          );
        }
      }
      for (const n of j.notes ?? []) {
        await db.query(
          `INSERT INTO job_notes
             (company_id, job_id, author_user_id, author_name, body, visible_to_customer, visible_to_contractor)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [companyId, jobId, ownerId, `${c.owner.firstName} ${c.owner.lastName}`, n.body, n.customer ?? false, n.contractor ?? false],
        );
      }
    }

    await db.query('INSERT INTO invoice_counters (company_id, last_number) VALUES ($1, $2)', [companyId, invoiceNumber]);

    // One quote waiting for an answer.
    const quoteId = await insertId(
      db,
      `INSERT INTO quotes
         (company_id, number, customer_id, title, status, issued_on, expires_on,
          subtotal_cents, tax_cents, total_cents, sent_at)
       VALUES ($1, 1001, $2, 'Yearly maintenance visit', 'sent', now()::date, now()::date + 30, 24000, 0, 24000, now())
       RETURNING id`,
      [companyId, customerIds[0]],
    );
    await db.query(
      `INSERT INTO quote_items
         (company_id, quote_id, position, description, quantity, unit_price_cents, amount_cents)
       VALUES ($1, $2, 1, 'Labor', 2, 12000, 24000)`,
      [companyId, quoteId],
    );
    await db.query('INSERT INTO checklists (company_id, name, items) VALUES ($1, $2, $3)', [
      companyId,
      'Yearly maintenance visit',
      ['Take photos before starting', 'Check for leaks and loose connections', 'Clean the filters', 'Test before leaving'],
    ]);
    await db.query(
      `INSERT INTO equipment
         (company_id, customer_id, name, make, model, serial_number, location, installed_on, warranty_until, updated_by_name, place_id)
       VALUES ($1, $2, 'Water heater', 'Northfield', 'NF-50G', 'NF50-118204', 'Garage', now()::date - 400, now()::date + 1800, $3,
         (SELECT id FROM customer_places WHERE company_id = $1 AND customer_id = $2 AND is_main))`,
      [companyId, customerIds[0], `${c.owner.firstName} ${c.owner.lastName}`],
    );

    // Insurance that runs out soon, which shows the warning.
    await db.query(
      `INSERT INTO contractor_papers (company_id, contractor_id, kind, number, issuer, expires_on, updated_by_name)
       VALUES ($1, $2, 'license', 'LIC-20418', 'Oregon CCB', now()::date + 400, $3),
              ($1, $2, 'insurance', 'POL-77310', 'Harbor Mutual', now()::date + 20, $3)`,
      [companyId, contractorIds[0], `${c.owner.firstName} ${c.owner.lastName}`],
    );

    // One request from someone who is not a customer yet.
    await db.query(
      `INSERT INTO work_requests
         (company_id, first_name, last_name, email, phone, address_line1, city, state, postal_code, description, preferred_time)
       VALUES ($1, 'Morgan', 'Ellery', 'morgan.ellery@example.test', '503-555-0288', '418 SE Harrison St', 'Portland', 'OR', '97214',
               'I just bought this house and would like someone to look everything over.', 'Weekday mornings')`,
      [companyId],
    );
    await db.query('INSERT INTO quote_counters (company_id, last_number) VALUES ($1, 1001)', [companyId]);
    summary.companies.push({ id: companyId, name: c.name, ownerEmail: c.owner.email });
  }

  return summary;
}

export const TENANT_TABLES = [
  'customer_places',
  'contractor_papers',
  'days_off',
  'job_crew',
  'job_changes',
  'job_costs',
  'job_equipment',
  'equipment',
  'job_checklist_items',
  'checklists',
  'work_requests',
  'quote_items',
  'quotes',
  'quote_counters',
  'invoice_payments',
  'invoice_items',
  'invoices',
  'invoice_counters',
  'customer_emails',
  'job_profile_photos',
  'photos',
  'job_notes',
  'customer_access',
  'price_list_items',
  'jobs',
  'contractors',
  'employees',
  'customers',
  'password_reset_tokens',
  'email_changes',
  'refresh_tokens',
  'users',
  'companies',
  // Not a company's own, but what a reset must also empty.
  'company_requests',
];

export async function truncateAll(db: pg.ClientBase | pg.Pool): Promise<void> {
  await db.query(`TRUNCATE ${TENANT_TABLES.join(', ')} RESTART IDENTITY CASCADE`);
}

if (import.meta.main) {
  try {
    assertSeedAllowed(process.env.NODE_ENV);
    const { env } = await import('../config/env.ts');
    assertSeedAllowed(env.nodeEnv);
    const { pool, withTransaction } = await import('./pool.ts');
    const { default: bcrypt } = await import('bcryptjs');
    const reset = process.argv.includes('--reset');

    try {
      const summary = await withTransaction(async (client) => {
        const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM companies');
        if ((rows[0]?.n ?? 0) > 0) {
          if (!reset) throw new Error('Database already has data. Run `npm run seed -- --reset` to wipe and reseed.');
          await truncateAll(client);
        }
        const hash = await bcrypt.hash(SEED_PASSWORD, env.bcryptCost);
        return seedDatabase(client, hash);
      });
      console.log('Seeded companies:');
      for (const c of summary.companies) console.log(`  ${c.name}  (owner login: ${c.ownerEmail})`);
      console.log(`All seeded logins use the password: ${SEED_PASSWORD}`);
    } finally {
      await pool.end();
    }
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  }
}
