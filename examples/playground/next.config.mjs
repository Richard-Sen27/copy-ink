/** @type {import('next').NextConfig} */
export default {
  devIndicators: false,
  // Next would otherwise leave notes for coding agents in this folder.
  agentRules: false,
  experimental: { agentUpgrade: false },
}
