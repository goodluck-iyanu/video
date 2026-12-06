-- Supabase Row-Level Security (RLS) policies and initial pricing_plans seed.
-- Apply in the Supabase SQL Editor after running `alembic upgrade head`.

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
ALTER TABLE pricing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE connected_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;

-- Direct owner isolation
CREATE POLICY users_self ON users FOR ALL USING (auth.uid() = id);
CREATE POLICY profiles_self ON profiles FOR ALL USING (auth.uid() = user_id);
CREATE POLICY organizations_owner ON organizations FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY teams_owner ON teams FOR ALL USING (
  EXISTS (SELECT 1 FROM organizations o WHERE o.id = teams.organization_id AND o.owner_id = auth.uid())
);
CREATE POLICY team_memberships_self ON team_memberships FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY projects_owner ON projects FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY videos_owner ON videos FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY video_metadata_owner ON video_metadata FOR SELECT USING (
  EXISTS (SELECT 1 FROM videos v WHERE v.id = video_metadata.video_id AND v.owner_id = auth.uid())
);
CREATE POLICY storage_owner ON storage_records FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY transcripts_owner ON transcripts FOR SELECT USING (
  EXISTS (SELECT 1 FROM videos v WHERE v.id = transcripts.video_id AND v.owner_id = auth.uid())
);
CREATE POLICY transcript_segments_owner ON transcript_segments FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM transcripts t JOIN videos v ON v.id = t.video_id
    WHERE t.id = transcript_segments.transcript_id AND v.owner_id = auth.uid()
  )
);
CREATE POLICY ai_analyses_owner ON ai_analyses FOR SELECT USING (
  EXISTS (SELECT 1 FROM videos v WHERE v.id = ai_analyses.video_id AND v.owner_id = auth.uid())
);
CREATE POLICY clip_candidates_owner ON clip_candidates FOR SELECT USING (
  EXISTS (SELECT 1 FROM videos v WHERE v.id = clip_candidates.video_id AND v.owner_id = auth.uid())
);
CREATE POLICY brand_kits_owner ON brand_kits FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY clips_owner ON clips FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY editing_instructions_owner ON editing_instructions FOR ALL USING (
  EXISTS (SELECT 1 FROM clips c WHERE c.id = editing_instructions.clip_id AND c.owner_id = auth.uid())
);
CREATE POLICY rendering_jobs_owner ON rendering_jobs FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY exported_files_owner ON exported_files FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY subscriptions_owner ON subscriptions FOR ALL USING (auth.uid() = user_id);
CREATE POLICY credit_balances_owner ON credit_balances FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY credit_transactions_owner ON credit_transactions FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY payments_owner ON payments FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY connected_accounts_owner ON connected_accounts FOR ALL USING (auth.uid() = user_id);
CREATE POLICY api_usage_owner ON api_usage FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY notifications_owner ON notifications FOR ALL USING (auth.uid() = user_id);
CREATE POLICY support_tickets_owner ON support_tickets FOR ALL USING (auth.uid() = user_id);
CREATE POLICY pricing_plans_public_read ON pricing_plans FOR SELECT USING (is_active = true);
-- payment_webhooks, audit_logs, and platform_settings intentionally have zero client RLS policies (backend service role only)
