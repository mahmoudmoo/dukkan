# Launch kit (draft, not posted)

Everything here is a draft for the owner to review and publish by hand. Nothing in it has been
posted, and nothing has been changed on GitHub or LinkedIn.

## LinkedIn post (English)

1,099 characters with the hashtags (LinkedIn allows 3,000; the first line is the hook that shows
before "see more").

```text
I built an online store where you can search for "something for the gym" in Arabic and get running shoes, a yoga mat and a water bottle, even though no product is called that.

Dukkan (دكّان) is a bilingual store (Arabic RTL + English) with semantic search and an AI shopping assistant:

• Search by meaning: products are embedded with Gemini and stored in Postgres with pgvector, then merged with keyword results using Reciprocal Rank Fusion. Measured on 24 real queries, not guessed.
• An assistant that can only propose: it searches the real catalog and suggests a product, but your cart changes only when you tap Yes. Prompt-injection tests check it stays that way.
• A checkout that behaves like a real one: stock that never goes below zero, idempotency keys so a double click is one order, and a test card instead of real money.

NestJS, Next.js, Prisma, Postgres, Gemini, Playwright, GitHub Actions to Vercel, with 2,000+ tests and no real AI call in CI.

Try it: https://dukkan-web-three.vercel.app/en
Code: https://github.com/mahmoudmoo/dukkan

#SemanticSearch #AI #NestJS #NextJS #pgvector
```

## نسخة عربية قصيرة

```text
عملت متجر أونلاين لو كتبت فيه "حاجة للجيم" يطلعلك جزمة جري ومات يوجا وزمزمية، مع إن مفيش منتج اسمه كده.

دكّان متجر بالعربي والإنجليزي فيه:
• بحث بالمعنى مش بالكلمة بس (Gemini + pgvector)
• مساعد تسوق بيقترح منتجات حقيقية، ومبيضيفش حاجة للسلة غير لما تدوس "أيوه"
• دفع زي الحقيقي: مخزون مبيقلش عن صفر، وضغطة مرتين = طلب واحد، وكارت تجريبي بدل فلوس حقيقية

جربه: https://dukkan-web-three.vercel.app/ar
الكود: https://github.com/mahmoudmoo/dukkan

#AI #NestJS #NextJS #pgvector
```

## Media to attach

1. `docs/media/demo.gif`: search "حاجة للجيم", the assistant proposes, confirm, checkout (best
   attachment; LinkedIn shows a GIF as an image, so a short MP4 of the same run also works).
2. `docs/screenshots/assistant-desktop-en.png` and `docs/screenshots/assistant-desktop-ar.png`: the
   assistant over the search results.
3. `docs/screenshots/checkout-mobile-en.png`: checkout on a phone.

A recording of the live site with the real Gemini model is even better once `GEMINI_API_KEY` is set.

## Owner checklist (needs your accounts)

- [ ] The live demo works: Vercel and Neon secrets set, the Deploy workflow green, `/health` shows the
      latest commit, `GEMINI_API_KEY` and `CRON_SECRET` set (see [deploy.md](deploy.md)).
- [ ] Decide whether the live demo shares a shopper login in the README or visitors just sign up
      (the README says "sign up with any email" today). Keep the admin password private.
- [ ] Run `pnpm --filter @dukkan/api search:eval --url https://dukkan-api.vercel.app` and paste the
      Gemini row into the README's search table.
- [ ] Review and edit the post, then publish it; paste the post link into Linear DUK-23.
- [ ] GitHub repo settings: description "Bilingual (Arabic/English) store with semantic search and an
      AI shopping assistant (NestJS, Next.js, pgvector, Gemini)", website
      `https://dukkan-web-three.vercel.app`, topics `semantic-search`, `pgvector`, `ai-agent`,
      `function-calling`, `gemini`, `nestjs`, `nextjs`, `ecommerce`, `arabic`, `typescript`.
- [ ] Pin the repository on your GitHub profile next to Mawid and DocuBot.
- [ ] LinkedIn: add Dukkan under Projects and Featured, with the live link.
