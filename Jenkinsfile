pipeline {
  agent any
  stages {
    stage('Analyse') {
      steps {
        withSonarQubeEnv('sonarqube') {
          sh '''
            docker run --rm -u $(id -u):$(id -g) \
              -e SONAR_HOST_URL -e SONAR_TOKEN="$SONAR_AUTH_TOKEN" \
              -e SONAR_USER_HOME=/usr/src/.sonar \
              -v "$PWD:/usr/src" sonarsource/sonar-scanner-cli \
              -Dsonar.projectKey=my-app \
              -Dsonar.sources=. \
              -Dsonar.working.directory=/usr/src/.scannerwork \
              -Dsonar.exclusions=.sonar/**,.scannerwork/**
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
  }
}
