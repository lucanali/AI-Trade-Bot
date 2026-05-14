import { prisma } from "../lib/prisma";

async function cleanDatabase(): Promise<void> {
  try {
    const deletedTrades = await prisma.trade.deleteMany();
    console.log(`Deleted ${deletedTrades.count} records from Trade`);

    const deletedPositions = await prisma.position.deleteMany();
    console.log(`Deleted ${deletedPositions.count} records from Position`);

    const deletedUserStrategies = await prisma.userStrategy.deleteMany();
    console.log(`Deleted ${deletedUserStrategies.count} records from UserStrategy`);

    const deletedExchangeConnections = await prisma.exchangeConnection.deleteMany();
    console.log(`Deleted ${deletedExchangeConnections.count} records from ExchangeConnection`);

    const deletedUsers = await prisma.user.deleteMany();
    console.log(`Deleted ${deletedUsers.count} records from User`);

    console.log("Database cleaned successfully — ready for fresh data.");
  } catch (error) {
    console.error("Database cleanup failed:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void cleanDatabase();
