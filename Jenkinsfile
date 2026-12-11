pipeline {
  agent any
  stages {
    stage('Analyse') {
      steps {
        withSonarQubeEnv('sonarqube') {
          sh '''
            docker run --rm -u $(id -u):$(id -g) \
              -e SONAR_HOST_URL -e SONAR_TOKEN="$SONAR_AUTH_TOKEN" \
              -v "$PWD:/usr/src" sonarsource/sonar-scanner-cli \
              -Dsonar.projectKey=my-app -Dsonar.sources=.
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
