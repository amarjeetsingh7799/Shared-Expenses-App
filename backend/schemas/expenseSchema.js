const { z } = require('zod');

const expenseSchema = z.object({
  description: z.string().min(1, 'Description is required').max(255),
  amount_raw: z.number().positive('Amount must be positive'),
  currency: z.string().length(3).default('INR'),
  fx_rate: z.number().positive().optional(),
  paid_by: z.union([z.string(), z.number()]).transform(val => Number(val)),
  split_type: z.enum(['equal', 'exact', 'percentage', 'shares']).default('equal'),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a valid YYYY-MM-DD date'),
  category: z.string().optional(),
  notes: z.string().max(1000).optional(),
  participants: z.array(z.union([z.string(), z.number()]).transform(val => Number(val))).min(1, 'At least one participant required'),
  split_values: z.array(z.union([z.string(), z.number()]).transform(val => Number(val))).optional(),
  is_settlement: z.boolean().default(false).optional(),
  import_batch: z.string().optional(),
  source_row: z.number().int().optional()
});

module.exports = { expenseSchema };
