# Configura assinatura fixa e número de versão automático em android/app/build.gradle
p = 'android/app/build.gradle'
s = open(p, encoding='utf-8').read()
if 'signingConfigs' not in s:
    s = s.replace('        versionCode 1\n        versionName "1.0"',
        '        versionCode (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInteger()\n'
        '        versionName "1." + (System.getenv("GITHUB_RUN_NUMBER") ?: "0")')
    s = s.replace('    buildTypes {\n', '''    signingConfigs {
        estudaai {
            storeFile file("estudaai.keystore")
            storePassword "estudaai123"
            keyAlias "estudaai"
            keyPassword "estudaai123"
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.estudaai
        }
''', 1)
    s = s.replace('        release {\n', '        release {\n            signingConfig signingConfigs.estudaai\n', 1)
    open(p, 'w', encoding='utf-8').write(s)
    print('build.gradle ajustado')
assert 'signingConfig signingConfigs.estudaai' in s, 'Não consegui ajustar o build.gradle'
