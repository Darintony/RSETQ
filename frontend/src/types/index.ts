export type UserRole = 'student' | 'faculty' | 'shop_owner' | 'shop_staff' | 'admin';

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department?: string | null;
  roll_number?: string | null;
  phone?: string | null;
  is_verified: boolean;
  is_active: boolean;
  is_demo: boolean;
  created_at: string;
}

export interface PricingRule {
  bw_single_a4: number;
  bw_duplex_a4: number;
  color_single_a4: number;
  color_duplex_a4: number;
  a3_multiplier: number;
  stapling_price: number;
  binding_price: number;
  lamination_price: number;
  bulk_discount_pct: number;
  bulk_min_pages: number;
}

export interface Shop {
  id: string;
  name: string;
  slug: string;
  location: string;
  campus_zone: string;
  latitude: number;
  longitude: number;
  distance_meters: number;
  description: string;
  is_approved: boolean;
  is_active: boolean;
  is_paused: boolean;
  pause_reason?: string | null;
  is_available_now: boolean;
  is_demo: boolean;
  max_queue_capacity: number;
  expected_delay_minutes: number;
  operating_hours: { open: string; close: string };
  supported_services: string[];
  pricing: PricingRule;
  live_workload: {
    active_printers: number;
    total_printers: number;
    queue_length: number;
    total_workload_seconds: number;
    estimated_wait_minutes: number | null;
    as_of: string;
  };
  avg_rating?: number | null;
  review_count: number;
}

export interface PrintConfig {
  color_mode: 'bw' | 'color';
  copies: number;
  sides: 'single' | 'double';
  paper_size: 'A4' | 'A3' | 'Letter';
  orientation: 'portrait' | 'landscape';
  page_range: string;
  pages_per_sheet: 1 | 2 | 4;
  stapling: boolean;
  binding: boolean;
  lamination: boolean;
  notes: string;
}

export interface Order {
  id: string;
  order_code: string;
  shop_id: string;
  shop_name: string;
  shop_location: string;
  user_id?: string | null;
  guest_name?: string | null;
  walkin_token?: string | null;
  source: 'online' | 'walkin_staff' | 'walkin_qr' | 'batch';
  batch_id?: string | null;
  batch_segment_index?: number | null;
  document_id?: string | null;
  document_name?: string | null;
  document_deleted: boolean;
  status: string;
  rejection_reason?: string | null;
  is_confidential: boolean;
  confidential_released: boolean;
  confidential_release_pin?: string;
  needs_partial_check: boolean;
  print_config: PrintConfig;
  doc_pages: number;
  printed_sides: number;
  physical_sheets: number;
  confirmed_price: number;
  discount_amount: number;
  pricing_breakdown: Record<string, any>;
  payment_status: string;
  payment_method: string;
  receipt_number?: string | null;
  assigned_printer_id?: string | null;
  assigned_printer_name?: string | null;
  queue_position?: number | null;
  priority_score?: number | null;
  estimated_duration_sec: number;
  estimated_completion_at?: string | null;
  eta_seconds?: number | null;
  eta_range_min_sec: number;
  eta_range_max_sec: number;
  created_at: string;
  accepted_at?: string | null;
  started_at?: string | null;
  ready_at?: string | null;
  collected_at?: string | null;
  collection_short_code?: string;
  collection_qr_image?: string;
  status_history?: Array<{
    from_status?: string | null;
    to_status: string;
    note?: string | null;
    created_at: string;
  }>;
}

export interface Batch {
  id: string;
  batch_code: string;
  title: string;
  description: string;
  creator_id: string;
  creator_name: string;
  shop_id: string;
  shop_name: string;
  document_id?: string | null;
  document_name?: string | null;
  document_pages: number;
  default_config: PrintConfig;
  status: string;
  join_deadline: string;
  max_participants?: number | null;
  collection_window: string;
  bulk_discount_approved: boolean;
  approved_discount_pct: number;
  total_participants: number;
  total_copies: number;
  total_pages: number;
  total_normal_cost: number;
  total_batch_cost: number;
  total_savings: number;
  rejection_reason?: string | null;
  created_at: string;
  closed_at?: string | null;
  my_participation?: {
    copies: number;
    normal_price: number;
    individual_price: number;
    savings_amount: number;
    order_id?: string | null;
    status: string;
  } | null;
  participants?: Array<{
    id: string;
    user_id: string;
    full_name: string;
    roll_number?: string | null;
    copies: number;
    individual_price: number;
    order_id?: string | null;
    status: string;
  }>;
}

export interface Printer {
  id: string;
  shop_id: string;
  name: string;
  model: string;
  printer_type: string;
  ppm_bw: number;
  ppm_color: number;
  duplex_factor: number;
  supports_color: boolean;
  supports_duplex: boolean;
  supported_paper_sizes: string[];
  status: 'available' | 'printing' | 'offline' | 'maintenance' | 'paper_shortage' | 'error';
  current_job_id?: string | null;
  total_pages_printed: number;
  is_simulated: boolean;
  updated_at?: string;
}

export interface QueueItem {
  queue_entry_id: string;
  order_id: string;
  anonymous_token: string;
  order_code: string;
  source: string;
  batch_segment_index?: number | null;
  status: string;
  queue_status: string;
  queue_position: number;
  priority_score: number;
  manual_override: boolean;
  override_reason?: string | null;
  waiting_seconds: number;
  estimated_processing_seconds: number;
  assigned_printer_id?: string | null;
  assigned_printer_name: string;
  estimated_completion_at?: string | null;
  is_confidential: boolean;
  confidential_released: boolean;
  needs_partial_check: boolean;
  printed_sides: number;
  physical_sheets: number;
  confirmed_price: number;
  payment_status: string;
  print_config: PrintConfig;
}
