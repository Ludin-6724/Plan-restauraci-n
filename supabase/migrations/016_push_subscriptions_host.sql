-- Track the originating PWA host (e.g. plan-restauraci-n.vercel.app vs colibri-bosque.vercel.app)
-- so push notifications prioritize Bosque de Restauracion and avoid silent cross-origin routing.

alter table public.push_subscriptions
  add column if not exists app_host text not null default '';

create index if not exists push_subscriptions_user_host_idx
  on public.push_subscriptions (user_id, app_host);
