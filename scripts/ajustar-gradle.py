# Configura assinatura fixa e número de versão automático em android/app/build.gradle
import re
p = 'android/app/build.gradle'
s = open(p, encoding='utf-8').read()
if 'signingConfigs' not in s:
    # versão: usa o número da execução do GitHub Actions (cada APK novo instala por cima do antigo)
    s = re.sub(r'\n(\s*)versionCode\s+1\s*\n', r'\n\1versionCode = Integer.parseInt(System.getenv("GITHUB_RUN_NUMBER") ?: "1")\n', s, count=1)
    s = re.sub(r'\n(\s*)versionName\s+"1\.0"\s*\n', r'\n\1versionName = "1." + (System.getenv("GITHUB_RUN_NUMBER") ?: "0")\n', s, count=1)
    s = s.replace('    buildTypes {\n', '''    signingConfigs {
        estudaai {
            storeFile = file("estudaai.keystore")
            storePassword = "estudaai123"
            keyAlias = "estudaai"
            keyPassword = "estudaai123"
        }
    }
    buildTypes {
        debug {
            signingConfig = signingConfigs.estudaai
        }
''', 1)
    s = s.replace('        release {\n', '        release {\n            signingConfig = signingConfigs.estudaai\n', 1)
    # sem minificação: evita que o R8 remova classes dos plugins do Capacitor
    s = s.replace('minifyEnabled true', 'minifyEnabled false')
    open(p, 'w', encoding='utf-8').write(s)
    print('build.gradle ajustado')
assert 'GITHUB_RUN_NUMBER' in s and 'signingConfig = signingConfigs.estudaai' in s, 'Não consegui ajustar o build.gradle'
