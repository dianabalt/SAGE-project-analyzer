-- Add purchase_url column to product_alternatives table
-- This stores the direct retailer link where users can buy the product
-- (separate from alternative_url which points to ingredient source)

ALTER TABLE product_alternatives
ADD COLUMN IF NOT EXISTS purchase_url TEXT;

COMMENT ON COLUMN product_alternatives.purchase_url IS 'Direct retailer URL where users can purchase the alternative product (Amazon, Target, Sephora, etc.)';
