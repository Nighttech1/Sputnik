const axios = require('axios');

class AISummarizer {
  constructor(provider, apiKey) {
    this.provider = provider;
    this.apiKey = apiKey;
  }

  /**
   * Создать резюме диалога используя AI
   */
  async createSummary(messages, userContext) {
    if (this.provider === 'none' || !this.apiKey) {
      return this.createSimpleSummary(messages);
    }

    try {
      const prompt = this.buildSummaryPrompt(messages, userContext);
      
      if (this.provider === 'openai') {
        return await this.summarizeWithOpenAI(prompt);
      } else if (this.provider === 'anthropic') {
        return await this.summarizeWithAnthropic(prompt);
      } else {
        return this.createSimpleSummary(messages);
      }
    } catch (error) {
      console.error('Ошибка создания резюме через AI:', error);
      return this.createSimpleSummary(messages);
    }
  }

  /**
   * Создать простое резюме без AI
   */
  createSimpleSummary(messages) {
    const userMessages = messages.filter(m => m.role === 'user');
    const assistantMessages = messages.filter(m => m.role === 'assistant');
    
    let summary = `Диалог состоял из ${messages.length} сообщений (${userMessages.length} от пользователя, ${assistantMessages.length} от ассистента).\n\n`;
    
    if (userMessages.length > 0) {
      summary += `Основные темы: ${userMessages.slice(0, 3).map(m => m.content.substring(0, 50) + '...').join('; ')}`;
    }
    
    return summary;
  }

  /**
   * Построить промпт для создания резюме
   */
  buildSummaryPrompt(messages, userContext) {
    let prompt = `Создай краткое резюме следующего диалога между пользователем и AI-ассистентом Cortana. Выдели ключевые темы, решения, инсайты и важные детали о пользователе.\n\n`;
    
    if (userContext) {
      prompt += `Контекст пользователя:\n${userContext}\n\n`;
    }
    
    prompt += `Диалог:\n`;
    for (const msg of messages) {
      const role = msg.role === 'user' ? 'Пользователь' : 'Cortana';
      prompt += `${role}: ${msg.content}\n\n`;
    }
    
    prompt += `\nСоздай структурированное резюме в формате:\n`;
    prompt += `1. Основные темы обсуждения\n`;
    prompt += `2. Ключевые инсайты о пользователе\n`;
    prompt += `3. Решения и планы\n`;
    prompt += `4. Важные детали для запоминания\n`;
    
    return prompt;
  }

  /**
   * Резюме через OpenAI
   */
  async summarizeWithOpenAI(prompt) {
    const response = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model: 'gpt-4',
        messages: [
          { role: 'system', content: 'Ты помощник, создающий краткие и информативные резюме диалогов.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.7,
        max_tokens: 1000
      },
      {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        }
      }
    );

    return response.data.choices[0].message.content;
  }

  /**
   * Резюме через Anthropic Claude
   */
  async summarizeWithAnthropic(prompt) {
    const response = await axios.post(
      'https://api.anthropic.com/v1/messages',
      {
        model: 'claude-3-sonnet-20240229',
        max_tokens: 1000,
        messages: [
          { role: 'user', content: prompt }
        ]
      },
      {
        headers: {
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json'
        }
      }
    );

    return response.data.content[0].text;
  }

  /**
   * Извлечь ключевые инсайты из диалога
   */
  extractKeyInsights(messages) {
    const insights = [];
    
    // Простой анализ: ищем упоминания целей, привычек, мечт
    for (const msg of messages) {
      const content = msg.content.toLowerCase();
      
      if (content.includes('цель') || content.includes('хочу достичь')) {
        insights.push(`Цель: ${msg.content.substring(0, 100)}...`);
      }
      
      if (content.includes('привычка') || content.includes('каждый день')) {
        insights.push(`Привычка: ${msg.content.substring(0, 100)}...`);
      }
      
      if (content.includes('мечта') || content.includes('мечтаю')) {
        insights.push(`Мечта: ${msg.content.substring(0, 100)}...`);
      }
    }
    
    return insights.join('\n');
  }
}

module.exports = AISummarizer;
