const { z } = require('zod');

const settlementSchema = z.object({
  paid_by: z.union([z.string(), z.number()]).transform(val => Number(val)),
  paid_to: z.union([z.string(), z.number()]).transform(val => Number(val)),
  amount: z.union([z.string(), z.number()]).transform(val => Number(val)).refine(val => val > 0, 'Amount must be positive'),
  settled_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a valid YYYY-MM-DD date'),
  notes: z.string().max(1000).optional()
}).refine(data => data.paid_by !== data.paid_to, {
  message: "paid_by and paid_to must be different people",
  path: ["paid_to"]
});

module.exports = { settlementSchema };
