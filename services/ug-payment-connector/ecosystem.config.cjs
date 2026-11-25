module.exports = {
  apps: [
    {
      name: "otya-ug-connector-api",
      cwd: "/opt/otya/ug-payment-connector",
      script: "dist/src/server.js",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "350M",
      exp_backoff_restart_delay: 100,
      kill_timeout: 10000,
      listen_timeout: 10000,
      node_args: "--disable-proto=throw",
      env: {
        NODE_ENV: "production",
        OTYA_ENV_FILE: "/etc/otya/ug-payment-connector.env"
      },
      out_file: "/var/log/otya-connector/api.out.log",
      error_file: "/var/log/otya-connector/api.error.log",
      merge_logs: true,
      time: true
    },
    {
      name: "otya-ug-connector-worker",
      cwd: "/opt/otya/ug-payment-connector",
      script: "dist/src/worker.js",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "350M",
      exp_backoff_restart_delay: 100,
      kill_timeout: 15000,
      listen_timeout: 10000,
      node_args: "--disable-proto=throw",
      env: {
        NODE_ENV: "production",
        OTYA_ENV_FILE: "/etc/otya/ug-payment-connector.env"
      },
      out_file: "/var/log/otya-connector/worker.out.log",
      error_file: "/var/log/otya-connector/worker.error.log",
      merge_logs: true,
      time: true
    }
  ]
};
