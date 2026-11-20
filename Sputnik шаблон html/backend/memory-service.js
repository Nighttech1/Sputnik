const fs = require('fs-extra');
const path = require('path');

class MemoryService {
  /**
   * @param {string} storagePath - основной путь хранения (облако/VPS)
   * @param {string|string[]} [backupPaths] - путь или массив путей для дублирования (например, папка на ноутбуке)
   */
  constructor(storagePath, backupPaths = []) {
    this.storagePath = storagePath || './memory_storage';
    this.shortTermPath = path.join(this.storagePath, 'short_term');
    this.longTermPath = path.join(this.storagePath, 'long_term');
    this.longTermDailyPath = path.join(this.longTermPath, 'daily_summaries');
    this.backupPaths = Array.isArray(backupPaths) ? backupPaths : (backupPaths ? [backupPaths] : []);
    this.ensureStorageExists();
  }

  /**
   * Создаем папку для хранения памяти если её нет
   */
  async ensureStorageExists() {
    await fs.ensureDir(this.storagePath);
    await fs.ensureDir(this.shortTermPath);
    await fs.ensureDir(this.longTermPath);
    await fs.ensureDir(this.longTermDailyPath);
  }

  /**
   * Записать файл во все резервные пути (игнорируем ошибки — ноут может быть выключен)
   */
  async _writeToBackups(filePath, content, relativeSubPath = '') {
    const filename = path.basename(filePath);
    for (const backupPath of this.backupPaths) {
      if (!backupPath || typeof backupPath !== 'string') continue;
      try {
        const targetDir = relativeSubPath ? path.join(backupPath.trim(), relativeSubPath) : backupPath.trim();
        const fullPath = path.join(targetDir, filename);
        await fs.ensureDir(targetDir);
        await fs.writeFile(fullPath, content, 'utf-8');
        console.log(`[Memory] Дублировано в ${backupPath}`);
      } catch (err) {
        console.warn(`[Memory] Не удалось записать в ${backupPath}:`, err.message);
      }
    }
  }

  async _collectSessionsFromDir(dirPath) {
    const sessions = [];
    const files = await fs.readdir(dirPath);
    for (const file of files) {
      if (!file.endsWith('.md')) continue;
      const filePath = path.join(dirPath, file);
      const stats = await fs.stat(filePath);
      const content = await fs.readFile(filePath, 'utf-8');
      const firstLine = content.split('\n')[0].replace(/^#\s*/, '');
      sessions.push({
        id: file.replace('.md', ''),
        filename: file,
        title: firstLine || 'Без названия',
        date: stats.mtime,
        size: stats.size
      });
    }
    return sessions;
  }

  /**
   * Получить список всех сессий
   */
  async getAllSessions() {
    try {
      const sessions = await this._collectSessionsFromDir(this.shortTermPath);

      // Сортируем по дате (новые сверху)
      sessions.sort((a, b) => b.date - a.date);
      
      return sessions;
    } catch (error) {
      console.error('Ошибка получения списка сессий:', error);
      return [];
    }
  }

  /**
   * Получить содержимое конкретной сессии
   */
  async getSession(sessionId) {
    try {
      const candidates = [
        path.join(this.shortTermPath, `${sessionId}.md`),
        path.join(this.longTermDailyPath, `${sessionId}.md`),
        path.join(this.longTermPath, `${sessionId}.md`)
      ];
      for (const filePath of candidates) {
        if (await fs.pathExists(filePath)) {
          return await fs.readFile(filePath, 'utf-8');
        }
      }
      return null;
    } catch (error) {
      console.error(`Ошибка чтения сессии ${sessionId}:`, error);
      return null;
    }
  }

  /**
   * Получить всю память (все сессии объединенные)
   */
  async getAllMemory() {
    try {
      const sessions = await this.getAllSessions();
      const longTermFiles = await this._collectSessionsFromDir(this.longTermDailyPath);
      longTermFiles.sort((a, b) => b.date - a.date);
      let fullMemory = '';

      // Long-term summaries first, then short-term raw dialogues.
      for (const summary of longTermFiles.slice(0, 30)) {
        const content = await fs.readFile(path.join(this.longTermDailyPath, summary.filename), 'utf-8');
        fullMemory += content + '\n\n---\n\n';
      }
      for (const session of sessions) {
        const content = await this.getSession(session.id);
        if (content) {
          fullMemory += content + '\n\n---\n\n';
        }
      }

      return fullMemory.trim();
    } catch (error) {
      console.error('Ошибка получения всей памяти:', error);
      return '';
    }
  }

  /**
   * Сохранить новую сессию
   */
  async saveSession(sessionData) {
    try {
      const timestamp = Date.now();
      const sessionId = `session_${timestamp}`;
      const filename = `${sessionId}.md`;
      const filePath = path.join(this.shortTermPath, filename);

      // Форматируем данные сессии в Markdown
      let markdown = `# ${sessionData.title || 'Диалог с Cortana'}\n\n`;
      markdown += `**Дата:** ${new Date(timestamp).toLocaleString('ru-RU')}\n\n`;
      
      if (sessionData.summary) {
        markdown += `## Резюме\n\n${sessionData.summary}\n\n`;
      }

      if (sessionData.userContext) {
        markdown += `## Контекст пользователя\n\n${sessionData.userContext}\n\n`;
      }

      if (sessionData.messages && sessionData.messages.length > 0) {
        markdown += `## История диалога\n\n`;
        for (const msg of sessionData.messages) {
          const role = msg.role === 'user' ? 'Пользователь' : 'Cortana';
          markdown += `### ${role}\n${msg.content}\n\n`;
        }
      }

      if (sessionData.keyInsights) {
        markdown += `## Ключевые инсайты\n\n${sessionData.keyInsights}\n\n`;
      }

      await fs.writeFile(filePath, markdown, 'utf-8');

      // Дублируем в резервные пути (ноутбук, NAS и т.д.)
      await this._writeToBackups(filePath, markdown, 'short_term');

      return {
        success: true,
        sessionId,
        filename,
        message: 'Сессия успешно сохранена'
      };
    } catch (error) {
      console.error('Ошибка сохранения сессии:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Удалить сессию
   */
  async deleteSession(sessionId) {
    try {
      const filePath = path.join(this.shortTermPath, `${sessionId}.md`);
      if (await fs.pathExists(filePath)) await fs.unlink(filePath);
      return { success: true, message: 'Сессия удалена' };
    } catch (error) {
      console.error(`Ошибка удаления сессии ${sessionId}:`, error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Получить статистику памяти
   */
  async getMemoryStats() {
    try {
      const sessions = await this.getAllSessions();
      const totalSize = sessions.reduce((sum, s) => sum + s.size, 0);
      
      return {
        totalSessions: sessions.length,
        totalSize: totalSize,
        oldestSession: sessions.length > 0 ? sessions[sessions.length - 1].date : null,
        newestSession: sessions.length > 0 ? sessions[0].date : null
      };
    } catch (error) {
      console.error('Ошибка получения статистики:', error);
      return null;
    }
  }

  /**
   * Создать сводный файл за период (неделя/месяц)
   */
  async createSummary(period = 'month') {
    try {
      const sessions = await this.getAllSessions();
      const now = new Date();
      let cutoffDate;

      if (period === 'week') {
        cutoffDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      } else if (period === 'month') {
        cutoffDate = new Date(now.getFullYear(), now.getMonth(), 1);
      } else {
        cutoffDate = new Date(0); // All time
      }

      // Фильтруем сессии за период
      const periodSessions = sessions.filter(s => new Date(s.date) >= cutoffDate);

      if (periodSessions.length === 0) {
        return null;
      }

      // Создаем сводный файл
      let summary = `# Сводка памяти за ${period === 'week' ? 'неделю' : 'месяц'}\n\n`;
      summary += `**Период:** ${cutoffDate.toLocaleDateString('ru-RU')} - ${now.toLocaleDateString('ru-RU')}\n\n`;
      summary += `**Всего сессий:** ${periodSessions.length}\n\n`;
      summary += `---\n\n`;

      // Извлекаем только резюме и ключевые инсайты из каждой сессии
      for (const session of periodSessions) {
        const content = await this.getSession(session.id);
        if (content) {
          // Извлекаем резюме
          const summaryMatch = content.match(/## Резюме\s*\n\n([\s\S]*?)(?=\n## |$)/);
          const insightsMatch = content.match(/## Ключевые инсайты\s*\n\n([\s\S]*?)(?=\n## |$)/);
          
          summary += `## ${session.title}\n\n`;
          summary += `**Дата:** ${new Date(session.date).toLocaleString('ru-RU')}\n\n`;
          
          if (summaryMatch) {
            summary += `### Резюме\n${summaryMatch[1]}\n\n`;
          }
          
          if (insightsMatch) {
            summary += `### Инсайты\n${insightsMatch[1]}\n\n`;
          }
          
          summary += `---\n\n`;
        }
      }

      // Сохраняем сводный файл
      const summaryFilename = `summary_${period}_${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, '0')}.md`;
      const summaryPath = path.join(this.longTermDailyPath, summaryFilename);
      await fs.writeFile(summaryPath, summary, 'utf-8');

      return {
        filename: summaryFilename,
        path: summaryPath,
        sessionsCount: periodSessions.length,
        period: period
      };
    } catch (error) {
      console.error('Ошибка создания сводки:', error);
      return null;
    }
  }

  /**
   * Получить сводную память (оптимизированная версия)
   */
  async getSummaryMemory() {
    try {
      // Сначала пытаемся загрузить последний сводный файл за месяц
      const files = await fs.readdir(this.longTermDailyPath);
      const summaryFiles = files.filter(f => f.startsWith('summary_month_') && f.endsWith('.md'));
      
      if (summaryFiles.length > 0) {
        // Берем последний сводный файл
        summaryFiles.sort().reverse();
        const latestSummary = summaryFiles[0];
        const summaryPath = path.join(this.longTermDailyPath, latestSummary);
        const summaryContent = await fs.readFile(summaryPath, 'utf-8');
        
        // Также добавляем сессии за последнюю неделю (если есть)
        const weekSummary = await this.createSummary('week');
        let weekContent = '';
        if (weekSummary) {
          weekContent = await fs.readFile(weekSummary.path, 'utf-8');
        }
        
        return {
          summary: summaryContent + (weekContent ? '\n\n---\n\n' + weekContent : ''),
          isSummary: true,
          stats: await this.getMemoryStats()
        };
      }

      // Если сводных файлов нет, возвращаем полную память
      const fullMemory = await this.getAllMemory();
      return {
        summary: fullMemory,
        isSummary: false,
        stats: await this.getMemoryStats()
      };
    } catch (error) {
      console.error('Ошибка получения сводной памяти:', error);
      return {
        summary: '',
        isSummary: false,
        stats: null
      };
    }
  }

  /**
   * Создать short-term -> long-term сводку по конкретному дню (YYYY-MM-DD).
   * Использует aiSummarizer при наличии.
   */
  async createDailyLongTermSummary(dateKey, aiSummarizer) {
    try {
      const targetName = `daily_summary_${dateKey}.md`;
      const targetPath = path.join(this.longTermDailyPath, targetName);
      if (await fs.pathExists(targetPath)) {
        return { success: true, skipped: true, filename: targetName };
      }

      const sessions = await this.getAllSessions();
      const daySessions = sessions.filter(s => {
        const d = new Date(s.date);
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return k === dateKey;
      });
      if (daySessions.length === 0) {
        return { success: true, skipped: true, reason: 'no sessions for day', filename: targetName };
      }

      const stitchedMessages = [];
      for (const s of daySessions) {
        const content = await this.getSession(s.id);
        if (!content) continue;
        const userChunks = [...content.matchAll(/### Пользователь\s+([\s\S]*?)(?=\n###|$)/g)].map(m => m[1].trim());
        const aiChunks = [...content.matchAll(/### Cortana\s+([\s\S]*?)(?=\n###|$)/g)].map(m => m[1].trim());
        for (const u of userChunks) stitchedMessages.push({ role: 'user', content: u });
        for (const a of aiChunks) stitchedMessages.push({ role: 'assistant', content: a });
      }
      if (stitchedMessages.length === 0) {
        return { success: true, skipped: true, reason: 'no parsable messages', filename: targetName };
      }

      const summaryText = aiSummarizer
        ? await aiSummarizer.createSummary(stitchedMessages, `daily_summary:${dateKey}`)
        : `Сводка за ${dateKey}: ${stitchedMessages.length} сообщений.`;
      const keyInsights = aiSummarizer ? aiSummarizer.extractKeyInsights(stitchedMessages) : '';

      let markdown = `# Long-term summary ${dateKey}\n\n`;
      markdown += `**Источник:** short_term_memory\n`;
      markdown += `**Сессий за день:** ${daySessions.length}\n\n`;
      markdown += `## Краткая сводка\n\n${summaryText}\n\n`;
      if (keyInsights && keyInsights.trim().length > 0) {
        markdown += `## Полезные факты\n\n${keyInsights}\n\n`;
      }
      markdown += `## Сессии-источники\n\n`;
      for (const s of daySessions) {
        markdown += `- ${new Date(s.date).toLocaleString('ru-RU')} — ${s.title} (${s.id})\n`;
      }

      await fs.writeFile(targetPath, markdown, 'utf-8');
      await this._writeToBackups(targetPath, markdown, path.join('long_term', 'daily_summaries'));

      return {
        success: true,
        filename: targetName,
        sessionsCount: daySessions.length
      };
    } catch (error) {
      console.error('Ошибка создания daily long-term summary:', error);
      return { success: false, error: error.message };
    }
  }
}

module.exports = MemoryService;
