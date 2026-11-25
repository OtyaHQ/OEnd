#!/usr/bin/env bash
set -euo pipefail

# Run on Ubuntu 24.04 LTS through AWS Systems Manager Session Manager.
# Never expose SSH or application ports to the public internet.

sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg nginx ufw unattended-upgrades

# Install Node.js 22 LTS. Promote OS/package versions through normal change control.
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo npm install --global pm2

# Dedicated non-root service identity.
if ! getent group otya >/dev/null; then sudo groupadd --system otya; fi
if ! id -u otya >/dev/null 2>&1; then
  sudo useradd --system --gid otya --home-dir /opt/otya --no-create-home --shell /usr/sbin/nologin otya
fi

sudo install -d -o otya -g otya -m 0750 /opt/otya
sudo install -d -o otya -g otya -m 0750 /opt/otya/ug-payment-connector
sudo install -d -o otya -g otya -m 0750 /var/log/otya-connector
sudo install -d -o root -g otya -m 0750 /etc/otya
sudo install -d -o root -g root -m 0750 /etc/cloudflared

# Root manages secrets; the service account receives read-only group access.
sudo touch /etc/otya/ug-payment-connector.env
sudo chown root:otya /etc/otya/ug-payment-connector.env
sudo chmod 0640 /etc/otya/ug-payment-connector.env

# Nginx and Fastify bind to loopback. cloudflared connects outbound.
sudo ufw --force reset
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow in on lo
sudo ufw allow out on lo
sudo ufw --force enable

node --version
npm --version

echo "Bootstrap complete."
echo "Associate the allocated Elastic IP with the EC2 network interface."
echo "Use an empty-inbound Security Group and an IAM role with AmazonSSMManagedInstanceCore."
echo "Provision private PostgreSQL and Redis, install secrets, then configure Nginx and cloudflared."
