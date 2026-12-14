pipeline {
  agent any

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
        }
      }
    }

    stage('Install & Test') {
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
      steps {
        withSonarQubeEnv("${SONAR_ENV}") {
          sh '''
            if command -v sonar-scanner >/dev/null 2>&1; then
              sonar-scanner \
                -Dsonar.projectKey=africapay-merchant-demo \
                -Dsonar.sources=src,server \
                -Dsonar.exclusions=**/*.test.ts,dist/**,node_modules/**
            else
              docker run --rm --network host -v "$WORKSPACE":/usr/src \
                -e SONAR_HOST_URL="$SONAR_HOST_URL" \
                -e SONAR_TOKEN="$SONAR_AUTH_TOKEN" \
                sonarsource/sonar-scanner-cli \
                -Dsonar.projectKey=africapay-merchant-demo \
                -Dsonar.sources=src,server \
                -Dsonar.exclusions=**/*.test.ts,dist/**,node_modules/**
            fi
          '''
        }
      }
    }

    stage('Quality Gate') {
      steps {
        timeout(time: 5, unit: 'MINUTES') {
          waitForQualityGate abortPipeline: true
        }
      }
    }

    stage('Docker Build & Push') {
      steps {
        withCredentials([usernamePassword(credentialsId: "${DOCKER_CRED_ID}", usernameVariable: 'REG_USER', passwordVariable: 'REG_PASS')]) {
          sh '''
            echo "$REG_PASS" | docker login $REGISTRY -u "$REG_USER" --password-stdin
            docker build -t $IMAGE_REPO:$IMAGE_TAG -t $IMAGE_REPO:latest .
            docker push $IMAGE_REPO:$IMAGE_TAG
            docker push $IMAGE_REPO:latest
            docker logout $REGISTRY
          '''
        }
      }
    }

    stage('Update GitOps Manifest for ArgoCD') {
      steps {
        withCredentials([gitUsernamePassword(credentialsId: "${GIT_CRED_ID}", gitToolName: 'Default')]) {
          sh '''
            sed -i "s|image: ${IMAGE_REPO}:.*|image: ${IMAGE_REPO}:${IMAGE_TAG}|" k8s/deployment.yaml
            git config user.name "Jenkins CI"
            git config user.email "jenkins@africapay.local"
            git add k8s/deployment.yaml
            git commit -m "chore(cd): bump image to ${IMAGE_TAG} [skip ci]" || true
            git push origin HEAD:main
          '''
        }
      }
    }
  }

  post {
    always {
      sh 'docker image prune -f || true'
    }
  }
}
