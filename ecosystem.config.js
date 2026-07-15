// ─────────────────────────────────────────────
// Configuracao do PM2 para o Sandbox SEFAZ/ANTT
// Sobe a API em modo producao (a partir do build em dist/).
// Uso:  pm2 start ecosystem.config.js
// ─────────────────────────────────────────────
module.exports = {
  apps: [
    {
      name: 'sandbox-sefaz',
      script: 'dist/server.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_memory_restart: '300M',
      env: {
        NODE_ENV: 'production',
      },
      // Carrega variaveis do .env automaticamente via dotenv no server.ts
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      merge_logs: true,
      time: true,
    },
  ],
}
