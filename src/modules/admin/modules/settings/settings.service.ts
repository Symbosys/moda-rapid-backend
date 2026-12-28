import { prisma } from '../../../../config/database';

export class AdminSettingsService {
  async listSettings() {
    const rawSettings = await prisma.adminSetting.findMany({
      orderBy: { key: 'asc' },
    });
    return { rawSettings };
  }

  async upsertSetting(key: string, value: string) {
    const cleanKey = key.trim().toUpperCase();
    return prisma.adminSetting.upsert({
      where: { key: cleanKey },
      update: { value: value.trim() },
      create: { key: cleanKey, value: value.trim() },
    });
  }
}
