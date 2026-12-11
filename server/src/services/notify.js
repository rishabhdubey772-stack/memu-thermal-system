const db = require('../lib/prisma');
const { notify } = require('../lib/utils');

async function notifySupervisors(prismaClient, notifyFn, { type, title, message, link }) {
  const supervisors = await prismaClient.user.findMany({
    where: { role: { in: ['SUPERVISOR', 'ADMIN'] }, isActive: true },
    select: { id: true },
  });
  for (const s of supervisors) {
    await notifyFn(s.id, type, title, message, link);
  }
}

module.exports = { notifySupervisors };
