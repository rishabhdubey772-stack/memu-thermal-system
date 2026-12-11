require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding MEMU Thermal database...');

  // Teams
  const teamsData = [
    { name: 'UNDER GEAR', code: 'UG' },
    { name: 'UPPER GEAR', code: 'EG' },
    { name: 'DMC', code: 'DMC' },
  ];
  const teams = {};
  for (const t of teamsData) {
    teams[t.code] = await prisma.team.upsert({
      where: { code: t.code },
      update: {},
      create: t,
    });
  }

  // Users (passwords from env or defaults for dev — CHANGE IN PRODUCTION)
  const adminPass = process.env.SEED_ADMIN_PASSWORD || 'Admin@123';
  const supPass = process.env.SEED_SUPERVISOR_PASSWORD || 'Supervisor@123';
  const techPass = process.env.SEED_TECHNICIAN_PASSWORD || 'Tech@123';

  const admin = await prisma.user.upsert({
    where: { email: 'admin@memu.local' },
    update: {},
    create: {
      name: 'System Admin',
      email: 'admin@memu.local',
      passwordHash: await bcrypt.hash(adminPass, 12),
      role: 'ADMIN',
    },
  });

  const supervisor = await prisma.user.upsert({
    where: { email: 'supervisor@memu.local' },
    update: {},
    create: {
      name: 'Chief Supervisor',
      email: 'supervisor@memu.local',
      passwordHash: await bcrypt.hash(supPass, 12),
      role: 'SUPERVISOR',
    },
  });

  const techs = [
    { name: 'Ravi Kumar', email: 'ravi.ug@memu.local', team: 'UG' },
    { name: 'Suresh Patel', email: 'suresh.ug@memu.local', team: 'UG' },
    { name: 'Amit Singh', email: 'amit.eg@memu.local', team: 'EG' },
    { name: 'Vikram Rao', email: 'vikram.eg@memu.local', team: 'EG' },
    { name: 'Deepak Joshi', email: 'deepak.dmc@memu.local', team: 'DMC' },
    { name: 'Manoj Verma', email: 'manoj.dmc@memu.local', team: 'DMC' },
  ];
  for (const t of techs) {
    await prisma.user.upsert({
      where: { email: t.email },
      update: { teamId: teams[t.team].id },
      create: {
        name: t.name,
        email: t.email,
        passwordHash: await bcrypt.hash(techPass, 12),
        role: 'TECHNICIAN',
        teamId: teams[t.team].id,
      },
    });
  }

  // Rakes
  for (let i = 1; i <= 10; i++) {
    const num = `RAKE-${String(i).padStart(3, '0')}`;
    await prisma.rake.upsert({ where: { rakeNumber: num }, update: {}, create: { rakeNumber: num } });
  }

  // Inspection points per team
  const pointDefs = [
    { team: 'UG', codes: ['UG-P01', 'UG-P02', 'UG-P03', 'UG-P04', 'UG-P05'] },
    { team: 'EG', codes: ['EG-P01', 'EG-P02', 'EG-P03', 'EG-P04', 'EG-P05'] },
    { team: 'DMC', codes: ['DMC-P01', 'DMC-P02', 'DMC-P03', 'DMC-P04', 'DMC-P05'] },
    { team: null, codes: ['GEN-P01', 'GEN-P02'] },
  ];
  for (const p of pointDefs) {
    for (const code of p.codes) {
      await prisma.inspectionPoint.upsert({
        where: { pointCode: code },
        update: {},
        create: { pointCode: code, teamId: p.team ? teams[p.team].id : null },
      });
    }
  }

  // Report recipients
  await prisma.reportRecipient.upsert({
    where: { email: 'supervisor@memu.local' },
    update: {},
    create: { email: 'supervisor@memu.local', name: 'Chief Supervisor' },
  });

  console.log('Seed complete.');
  console.log('  Admin:      admin@memu.local / ' + adminPass);
  console.log('  Supervisor: supervisor@memu.local / ' + supPass);
  console.log('  Technicians: ravi.ug@memu.local, suresh.ug@memu.local, amit.eg@memu.local, vikram.eg@memu.local, deepak.dmc@memu.local, manoj.dmc@memu.local / ' + techPass);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
