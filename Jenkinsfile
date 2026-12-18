pipeline {
  agent any

  options {
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  environment {
    REGISTRY       = 'docker.io'
    IMAGE_REPO     = 'miramosethkibet/africapay-merchant-demo'
    DOCKER_CRED_ID = 'dockerhub-credentials'
    GIT_CRED_ID    = 'jenkins-miramo-git-app'
    SONAR_ENV      = 'SonarQube'
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
        script {
          env.GIT_SHORT = sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
          env.IMAGE_TAG = "${env.BUILD_NUMBER}-${env.GIT_SHORT}"
          // Guard against CD feedback loop: the GitOps bump commit pushes to main,
          // which can re-trigger this job. Jenkins does not honor [skip ci] by default.
          env.IS_CD_BUMP = sh(
            script: "git log -1 --pretty=%B | grep -q '\\[skip ci\\]' && echo true || echo false",
            returnStdout: true
          ).trim()
        }
      }
    }

    stage('Install & Test') {
      when { expression { env.IS_CD_BUMP != 'true' } }
      steps {
        sh '''
          if command -v npm >/dev/null 2>&1; then
            npm ci && npm test && npm run build
          else
            docker run --rm -u $(id -u):$(id -g) -v "$WORKSPACE":/app -w /app -e HOME=/tmp node:20-bookworm \
              sh -c "npm ci && npm test && npm run build"
          fi
        '''
      }
    }

    stage('SonarQube Analysis') {
      when { expression { env.IS_CD_BUMP != 'true' } }
      steps {
        withSonarQubeEnv("${SONAR_ENV}") {
          sh '''
            if command -v sonar-scanner >/dev/null 2>&1; then
              sonar-scanner \
                -Dsonar.projectKey=africapay-merchant-demo \
                -Dsonar.sources=src,server \
                -Dsonar.exclusions=**/*.test.ts,dist/**,node_modules/**,.trivycache/**,.sonar/**
            else
              docker run --rm --network host -v "$WORKSPACE":/usr/src \
                -e SONAR_HOST_URL="$SONAR_HOST_URL" \
                -e SONAR_TOKEN="$SONAR_AUTH_TOKEN" \
                sonarsource/sonar-scanner-cli \
                -Dsonar.projectKey=africapay-merchant-demo \
                -Dsonar.sources=src,server \
                -Dsonar.exclusions=**/*.test.ts,dist/**,node_modules/**,.trivycache/**,.sonar/**
            fi
          '''
        }
      }
    }

    stage('Quality Gate') {
      when { expression { env.IS_CD_BUMP != 'true' } }
      steps {
        timeout(time: 5, unit: 'MINUTES') {
          waitForQualityGate abortPipeline: true
        }
      }
    }

    stage('Build & Scan Image') {
      when { expression { env.IS_CD_BUMP != 'true' } }
      steps {
        sh '''
          docker build -t $IMAGE_REPO:$IMAGE_TAG -t $IMAGE_REPO:latest .
          docker run --rm \
            -v /var/run/docker.sock:/var/run/docker.sock \
            -v "$WORKSPACE/.trivycache":/root/.cache/ \
            aquasec/trivy:latest image \
            --exit-code 1 --ignore-unfixed --severity HIGH,CRITICAL \
            $IMAGE_REPO:$IMAGE_TAG
        '''
      }
    }

    stage('Push Image') {
      when { expression { env.IS_CD_BUMP != 'true' } }
      steps {
        withCredentials([usernamePassword(credentialsId: "${DOCKER_CRED_ID}", usernameVariable: 'REG_USER', passwordVariable: 'REG_PASS')]) {
          sh '''
            echo "$REG_PASS" | docker login $REGISTRY -u "$REG_USER" --password-stdin
            docker push $IMAGE_REPO:$IMAGE_TAG
            docker push $IMAGE_REPO:latest
            docker logout $REGISTRY
          '''
        }
      }
    }

    stage('Update GitOps Manifest for ArgoCD') {
      when { expression { env.IS_CD_BUMP != 'true' } }
      steps {
        withCredentials([gitUsernamePassword(credentialsId: "${GIT_CRED_ID}", gitToolName: 'Default')]) {
          sh '''
            set -e
            git config user.name "Jenkins CI"
            git config user.email "jenkins@africapay.local"
            git fetch origin main
            git rebase origin/main
            sed -i "s|image: ${IMAGE_REPO}:.*|image: ${IMAGE_REPO}:${IMAGE_TAG}|" k8s/deployment.yaml
            grep -q "image: ${IMAGE_REPO}:${IMAGE_TAG}" k8s/deployment.yaml
            git add k8s/deployment.yaml
            if git diff --cached --quiet; then
              echo "Manifest already at ${IMAGE_TAG}; nothing to push."
            else
              git commit -m "chore(cd): bump image to ${IMAGE_TAG} [skip ci]"
              attempts=0
              until git push origin HEAD:main; do
                attempts=$((attempts + 1))
                if [ "$attempts" -ge 3 ]; then
                  echo "Push failed after ${attempts} attempts." >&2
                  exit 1
                fi
                git fetch origin main
                git rebase origin/main
              done
            fi
          '''
        }
      }
    }

    stage('Provision Infrastructure') {
      when { expression { env.IS_CD_BUMP != 'true' } }
      steps {
        // Triggers the separate Jenkins Pipeline job that uses infra/Jenkinsfile.
        // Create that job first with the name 'africapay-infra'.
        build job: 'africapay-infra', wait: false, parameters: [
          string(name: 'ACTION', value: 'apply'),
          string(name: 'AWS_REGION', value: 'eu-north-1'),
          string(name: 'SSH_KEY_NAME', value: 'jenkins-key-air'),
          string(name: 'ADMIN_CIDR', value: '0.0.0.0/0')
        ]
      }
    }
  }

  post {
    always {
      sh 'docker image prune -f || true'
    }
  }
}
