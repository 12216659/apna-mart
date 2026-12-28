-- One row for every PhonePe page opened for an order, so no money can arrive without us knowing which
-- order it belongs to: a second try, a payment that comes in after the order was closed, a refund.
create table app.payment_attempts (
  id text primary key, -- our id at PhonePe (merchantOrderId)
  order_id text not null references app.orders (id),
  amount bigint not null check (amount > 0), -- paise
  status text not null default 'creating' check (status in ('creating', 'pending', 'paid', 'failed')),
  checkout_url text,
  gateway_order_id text,
  transaction_id text,
  error text,
  expires_at timestamptz, -- when PhonePe's page closes
  checked_at timestamptz, -- when PhonePe was last asked
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  -- Money that has to go back: requested -> (an admin approves) -> processing -> done | failed.
  refund_status text check (refund_status in ('requested', 'processing', 'done', 'failed')),
  refund_id text unique, -- our id of the refund at PhonePe (merchantRefundId)
  refund_error text,
  refund_requested_at timestamptz,
  refund_checked_at timestamptz,
  refunded_at timestamptz,
  check (refund_status is null or status = 'paid')
);
create index payment_attempts_order_idx on app.payment_attempts (order_id);
create index payment_attempts_open_idx on app.payment_attempts (checked_at) where status = 'pending';
create index payment_attempts_refund_idx on app.payment_attempts (refund_requested_at) where refund_status in ('requested', 'processing', 'failed');
alter table app.payment_attempts enable row level security;
revoke all on app.payment_attempts from public;
