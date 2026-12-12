export type ProductVariant = {
  weight_grams: number      // identifies the pack size
  price: number
  original_price: number    // MRP / "was" price
  label?: string            // optional display name, e.g. "Family jar"
  sku?: string
  stock_qty?: number        // used when the product's stock_mode is 'per_variant'
}

export type ProductAttribute = { label: string; value: string }

export type Category = {
  id: string
  name: string
  slug: string
  parent_id: string | null
  description: string | null
  image_url: string | null
  sort_order: number
  is_active: boolean
}

export type Product = {
  id: string
  name: string
  slug: string
  description: string
  short_description: string
  variants: ProductVariant[]
  stock_qty: number
  category: 'chicken' | 'seafood' | 'vegetarian' | 'spice'
  accent_color: string        // hex — matches packaging
  tags: string[]              // e.g. ["smoky","bold","spicy"]
  badge?: string | null              // e.g. "Bestseller", "New"
  image_url: string
  is_active: boolean
  is_bestseller?: boolean
  created_at: string
  stock_mode?: 'shared' | 'per_variant'
  images?: string[]
  video_url?: string | null
  attributes?: ProductAttribute[]
  category_ids?: string[]
  publish_at?: string | null
  unpublish_at?: string | null
  archived_at?: string | null
  // Combos only: the products inside (added by the server, not stored).
  bundle?: ComboItem[]
}
// One product inside a combo. `stock` is that product's stock right now.
export type ComboItem = { id: string; slug: string; name: string; image_url: string; stock: number }
export type OrderStatus =
  | 'awaiting_payment' // prepaid order created, payment not yet received
  | 'pending'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'in_transit'
  | 'dispatched' // legacy status kept for older orders
  | 'delivered'
  | 'cancelled'

export const PACK_WEIGHTS = [200, 500, 1000] as const

export type StoreSettings = {
  accepting_orders: boolean
  closed_message: string | null
  enabled_weights: number[]
  online_payments_enabled: boolean
  deal_product_id: string | null
  deal_discount_percent: number | null
  deal_ends_at: string | null
  deal_title: string | null
  process_steps: ProcessStep[]
}

export type ProcessStep = { title: string; text: string }

export type Review = {
  id: string
  customer_name: string
  location: string | null
  review_text: string
  rating: number
  is_published: boolean
  sort_order: number
  created_at: string
}

// Active deal of the day, as shown on the storefront.
export type ActiveDeal = {
  productId: string
  discountPercent: number
  endsAt: string
  title: string | null
}

export type PaymentStatus =
  | 'not_required' // older pay-later orders
  | 'awaiting'
  | 'verifying' // customer entered a UPI UTR; owner is checking
  | 'paid'
  | 'failed'
  | 'expired'
  | 'refund_pending'
  | 'refunded'

export type Order = {
  id: string
  created_at: string
  user_id?: string
  customer_name: string
  customer_phone: string
  customer_email: string
  customer_address: string
  customer_city: string
  customer_pincode: string
  status: OrderStatus
  total_amount: number
  notes?: string
  items: OrderItem[]
  order_number?: number
  admin_notes?: string | null
  cancel_reason?: string | null
  edited_at?: string | null
  delivered_at?: string | null
  subtotal_amount?: number | null
  discount_amount?: number | null
  applied_promotions?: Array<{ id: string; name: string; code: string | null; amount: number }>
  payment_status?: PaymentStatus
  payment_provider?: string | null
  cf_payment_id?: string | null // old Cashfree orders
  payment_reference?: string | null // UPI UTR
  payment_amount?: number | null
  payment_session_id?: string | null
  payment_expires_at?: string | null
  paid_at?: string | null
  refunded_at?: string | null
  promo_usage_id?: string | null
}

export type OrderWithItems = Order & {
  order_items: OrderItem[]
}

export type OrderItem = {
  id: string
  order_id: string
  product_id: string
  product_name: string
  variant_weight_grams: number
  quantity: number
  unit_price: number
  subtotal: number
}

export type PlaceOrderPayload = {
  customer_name: string
  customer_phone: string
  customer_email: string
  customer_address: string
  customer_city: string
  customer_pincode: string
  notes?: string
  items: CartItem[]
}

export type CartItem = {
  product: Product
  variant: ProductVariant
  quantity: number
}

export type User = {
  id: string
  email: string | null
  full_name: string
  phone: string
  address?: string
  city?: string
  pincode?: string
  is_admin: boolean
  created_at: string
}

export type PromoCode = {
  id: string
  code: string
  discount: number
  type: 'percentage' | 'fixed'
  isActive: boolean
  usageLimit: number
  usedCount: number
  usedBy: Array<{
    userId?: string
    customerEmail?: string
    customerPhone?: string
    usedAt: string
  }>
  createdAt: string
}

export type PromoCodeUsage = {
  id: string
  promo_code_id: string
  user_id: string | null
  customer_email: string | null
  customer_phone: string | null
  used_at: string
}

export type PromoCodeRow = {
  id: string
  code: string
  discount: number
  type: 'percentage' | 'fixed'
  is_active: boolean
  usage_limit: number
  used_count: number
  created_at: string
  updated_at: string
}

export type RecipeIngredient = {
  text: string;
  order: number;
  section?: string;
};

export type RecipeStep = {
  text: string;
  order: number;
  stage?: string;
};

export type Recipe = {
  id: string;
  name: string;
  slug: string;
  short_description: string;
  full_description: string;
  ingredients: RecipeIngredient[];
  preparation_steps: RecipeStep[];
  cooking_time: number | null;
  preparation_time: number | null;
  total_time: number | null;
  servings: number | null;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  cuisine_or_category: string | null;
  is_vegetarian: boolean;
  is_featured: boolean;
  thumbnail_url: string | null;
  additional_images: string[];
  video_url: string | null;
  external_video_url: string | null;
  seo_title: string | null;
  seo_description: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
};

export type RecipeProduct = {
  id: string;
  recipe_id: string;
  product_id: string;
  recommended_quantity: string | null;
  created_at: string;
};

export type RecipeWithProducts = Recipe & {
  recipe_products: (RecipeProduct & {
    products: Product;
  })[];
};

export type Database = {
  public: {
    Tables: {
      products: {
        Row: Product;
        Insert: {
          name: string;
          slug: string;
          description: string;
          short_description: string;
          variants: ProductVariant[];
          stock_qty: number;
          category: Product['category'];
          accent_color: string;
          tags: string[];
          badge?: string | null;
          image_url: string;
          is_active: boolean;
        };
        Update: {
          name?: string;
          slug?: string;
          description?: string;
          short_description?: string;
          variants?: ProductVariant[];
          stock_qty?: number;
          category?: Product['category'];
          accent_color?: string;
          tags?: string[];
          badge?: string | null;
          image_url?: string;
          is_active?: boolean;
        }
      },
      recipes: {
        Row: Recipe;
        Insert: {
          name: string;
          slug: string;
          short_description: string;
          full_description: string;
          ingredients: RecipeIngredient[];
          preparation_steps: RecipeStep[];
          cooking_time?: number | null;
          preparation_time?: number | null;
          servings?: number | null;
          difficulty: Recipe['difficulty'];
          cuisine_or_category?: string | null;
          is_vegetarian?: boolean;
          is_featured?: boolean;
          thumbnail_url?: string | null;
          additional_images?: string[];
          video_url?: string | null;
          external_video_url?: string | null;
          seo_title?: string | null;
          seo_description?: string | null;
          is_published?: boolean;
        };
        Update: {
          name?: string;
          slug?: string;
          short_description?: string;
          full_description?: string;
          ingredients?: RecipeIngredient[];
          preparation_steps?: RecipeStep[];
          cooking_time?: number | null;
          preparation_time?: number | null;
          servings?: number | null;
          difficulty?: Recipe['difficulty'];
          cuisine_or_category?: string | null;
          is_vegetarian?: boolean;
          is_featured?: boolean;
          thumbnail_url?: string | null;
          additional_images?: string[];
          video_url?: string | null;
          external_video_url?: string | null;
          seo_title?: string | null;
          seo_description?: string | null;
          is_published?: boolean;
        };
      },
      recipe_products: {
        Row: RecipeProduct;
        Insert: {
          recipe_id: string;
          product_id: string;
          recommended_quantity?: string | null;
        };
        Update: {
          recipe_id?: string;
          product_id?: string;
          recommended_quantity?: string | null;
        };
      },
      promo_codes: {
        Row: PromoCodeRow;
        Insert: {
          code: string;
          discount: number;
          type: PromoCode['type'];
          is_active?: boolean;
          usage_limit: number;
          used_count?: number;
        };
        Update: {
          code?: string;
          discount?: number;
          type?: PromoCode['type'];
          is_active?: boolean;
          usage_limit?: number;
          used_count?: number;
        };
      },
      promo_code_usages: {
        Row: PromoCodeUsage;
        Insert: {
          promo_code_id: string;
          user_id?: string | null;
          customer_email?: string | null;
          customer_phone?: string | null;
        };
        Update: never;
      },
      store_settings: {
        Row: StoreSettings & { id: number; updated_at: string };
        Insert: Partial<StoreSettings> & { id?: number };
        Update: Partial<StoreSettings> & { updated_at?: string };
      },
      orders: { Row: Omit<Order, 'items'>; Insert: Omit<Order, 'id' | 'created_at' | 'items'>; Update: Partial<Order> },
      order_items: { Row: OrderItem; Insert: Omit<OrderItem, 'id' | 'subtotal'>; Update: Partial<OrderItem> },
      users: { Row: User; Insert: Omit<User, 'id' | 'created_at'>; Update: Partial<User> }
    }
  }
}
