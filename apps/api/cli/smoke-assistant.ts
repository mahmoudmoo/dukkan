/**
 * `pnpm --filter @dukkan/api ai:smoke-assistant`: the prototype's four conversations against the
 * real Gemini model, by hand only (never in CI, Standards §7). Needs GEMINI_API_KEY and a database
 * with the demo products (`pnpm db:seed`), from the environment or apps/api/.env. Prints each
 * reply, its product cards, any proposal, and the tools the model called. Proposals stay pending:
 * nothing is ever added to a cart without a confirm.
 */
// Must stay first: loads the env and picks the real model before AppModule is loaded.
import './smoke-assistant-env';

import { NestFactory } from '@nestjs/core';

import { type AssistantLocale } from '@dukkan/shared';

import { AppModule } from '../src/app.module';
import { AssistantService } from '../src/assistant/assistant.service';
import { PrismaService } from '../src/database/prisma.service';

/** The prototype's conversations; a second line in a conversation is a follow-up message. */
const CONVERSATIONS: { locale: AssistantLocale; messages: string[] }[] = [
  { locale: 'ar', messages: ['عايز أبدأ أتمرن في البيت، أجيب إيه؟'] },
  { locale: 'ar', messages: ['عايز هدية لصاحبي بيحب القهوة', 'ضيف أول واحدة للسلة'] },
  { locale: 'ar', messages: ['عايز سماعة تحت ١٠٠٠'] },
  { locale: 'en', messages: ['running shoes'] },
];

const print = (line: string) => process.stdout.write(`${line}\n`);

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const assistant = app.get(AssistantService);
    const prisma = app.get(PrismaService);
    for (const [index, conversation] of CONVERSATIONS.entries()) {
      print(`\n=== Conversation ${String(index + 1)} (${conversation.locale}) ===`);
      let guestCartId: string | undefined;
      let conversationId: string | undefined;
      for (const text of conversation.messages) {
        const started = Date.now();
        const { response, guestCartId: newCart } = await assistant.message(
          { guestCartId },
          { text, locale: conversation.locale, ...(conversationId ? { conversationId } : {}) },
        );
        guestCartId = newCart ?? guestCartId;
        conversationId = response.conversationId;
        print(`\n> ${text}`);
        print(`< ${response.reply.text}`);
        for (const product of response.reply.products ?? []) {
          print(`  [card] ${product.slug}: ${product.nameEn}, EGP ${String(product.priceEgp)}`);
        }
        const action = response.reply.pendingAction;
        if (action) {
          print(`  [proposal] add ${String(action.quantity)} x ${action.product.slug} (pending)`);
        }
        print(`  (${String(Date.now() - started)} ms)`);
      }
      const calls = await prisma.assistantToolCall.findMany({
        where: { conversationId: conversationId ?? '' },
        orderBy: { createdAt: 'asc' },
      });
      for (const call of calls) {
        print(`  [tool] ${call.name} ${JSON.stringify(call.args)} -> ${call.resultSummary}`);
      }
    }
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `smoke-assistant failed: ${error instanceof Error ? error.message : 'unknown'}\n`,
  );
  process.exitCode = 1;
});
