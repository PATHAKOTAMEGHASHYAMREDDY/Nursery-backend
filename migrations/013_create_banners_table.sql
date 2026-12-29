-- Migration: Create banners table for homepage hero images
-- Description: Vendors can upload and manage banner images for homepage
-- Date: 2024-12-03

-- Drop table if exists to recreate with correct structure
DROP TABLE IF EXISTS banners CASCADE;

-- Create banners table
CREATE TABLE banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(255) NOT NULL,
  subtitle TEXT,
  image_url TEXT NOT NULL,
  display_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index for active banners
CREATE INDEX idx_banners_active ON banners(is_active, display_order);

-- Insert default banner using the existing image
INSERT INTO banners (title, subtitle, image_url, display_order, is_active)
VALUES (
  'Welcome to GreenLeaf Nursery',
  'Bring nature home with our beautiful collection of plants',
  '/Nursery-Background.jpeg',
  1,
  true
);

-- Create updated_at trigger
CREATE OR REPLACE FUNCTION update_banners_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_banners_updated_at
  BEFORE UPDATE ON banners
  FOR EACH ROW
  EXECUTE FUNCTION update_banners_updated_at();
