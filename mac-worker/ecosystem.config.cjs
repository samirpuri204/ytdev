/**
 * PM2 config — optional, for auto-restart across crashes and logins.
 *
 *   npm i -g pm2
 *   pm2 start ecosystem.config.cjs
 *   pm2 save
 *   pm2 startup            # prints the command that makes it survive a reboot
 *
 * The worker reads .env itself, so secrets stay out of this file.
 */
module.exports = {
  apps: [
    {
      name: "ytdev-worker",
      script: "dist/server.js",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_restarts: 20,
      restart_delay: 3000,
      max_memory_restart: "700M",
      kill_timeout: 8000,
      out_file: "worker.out.log",
      error_file: "worker.err.log",
      time: true,
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
