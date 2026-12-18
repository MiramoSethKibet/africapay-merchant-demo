#!/usr/bin/env bash
# Recreate the Jenkins jobs from this repo, and optionally the SSH credential.
# The job XML files are versioned in infra/jenkins/jobs/.
# Secrets are NOT stored in the repo: pass the SSH private key path as an argument.
#
# Run on the Jenkins host:
#   sudo ./infra/jenkins/setup-jenkins.sh /path/to/jenkins-key-air.pem
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
JENKINS_HOME="${JENKINS_HOME:-/var/lib/jenkins}"
SSH_KEY_FILE="${1:-}"

for job in africapay-infra africaPay_Demo; do
  sudo install -d -o jenkins -g jenkins "$JENKINS_HOME/jobs/$job"
  sudo install -o jenkins -g jenkins -m 644 \
    "$REPO_DIR/infra/jenkins/jobs/${job}-config.xml" \
    "$JENKINS_HOME/jobs/$job/config.xml"
done

if [ -n "$SSH_KEY_FILE" ]; then
  # Create credential 'africapay-ssh-key' (user ubuntu) once at next startup.
  KEY_CONTENT="$(sudo cat "$SSH_KEY_FILE")"
  sudo tee "$JENKINS_HOME/init.groovy.d/africapay-ssh-key.groovy" >/dev/null <<EOF
import jenkins.model.*
import com.cloudbees.jenkins.plugins.sshcredentials.impl.*
import com.cloudbees.plugins.credentials.*
import com.cloudbees.plugins.credentials.domains.*

def store = SystemCredentialsProvider.instance.store
if (!store.credentials.any { it.id == 'africapay-ssh-key' }) {
  def key = new BasicSSHUserPrivateKey(
    CredentialsScope.GLOBAL, 'africapay-ssh-key', 'ubuntu',
    new BasicSSHUserPrivateKey.DirectEntryPrivateKeySource('''${KEY_CONTENT}'''),
    '', 'AfricaPay SSH key')
  store.addCredentials(Domain.global(), key)
  println 'AFRICAPAY_INIT: added credential africapay-ssh-key'
}
EOF
  sudo chown jenkins:jenkins "$JENKINS_HOME/init.groovy.d/africapay-ssh-key.groovy"
fi

sudo systemctl restart jenkins
echo "Jenkins jobs installed from repo."
