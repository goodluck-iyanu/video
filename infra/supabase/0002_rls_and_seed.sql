-- Supabase Row-Level Security (RLS) policies and initial pricing_plans seed.
-- Apply after running Alembic schema migrations on PostgreSQL/Supabase.

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE video_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE transcript_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE clip_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_kits ENABLE ROW LEVEL SECURITY;
ALTER TABLE clips ENABLE ROW LEVEL SECURITY;
ALTER TABLE editing_instructions ENABLE ROW LEVEL SECURITY;
ALTER TABLE rendering_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE exported_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE connected_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;

-- Tenant isolation policies (authenticated users access only their own rows)
CREATE POLICY users_self ON users FOR ALL USING (auth.uid() = id);
CREATE POLICY profiles_self ON profiles FOR ALL USING (auth.uid() = user_id);
CREATE POLICY projects_owner ON projects FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY videos_owner ON videos FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY storage_owner ON storage_records FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY brand_kits_owner ON brand_kits FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY clips_owner ON clips FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY rendering_jobs_owner ON rendering_jobs FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY exported_files_owner ON exported_files FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY subscriptions_owner ON subscriptions FOR ALL USING (auth.uid() = user_id);
CREATE POLICY credit_balances_owner ON credit_balances FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY credit_transactions_owner ON credit_transactions FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY payments_owner ON payments FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY connected_accounts_owner ON connected_accounts FOR ALL USING (auth.uid() = user_id);
CREATE POLICY notifications_owner ON notifications FOR ALL USING (auth.uid() = user_id);
CREATE POLICY support_tickets_owner ON support_tickets FOR ALL USING (auth.uid() = user_id);

-- Public read access for active pricing plans
ALTER TABLE pricing_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY pricing_plans_public_read ON pricing_plans FOR SELECT USING (is_active = true);
