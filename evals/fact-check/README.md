# Fact-check skills against jmix-framework sources

Скрипт `check_skills.py` читает `skills/*/SKILL.md`, извлекает упомянутые Java-идентификаторы (аннотации, `@JmixModule.id`, FQN, классы/интерфейсы, `Class#method`, `Class.CONST`, константы порядка, пакеты), ключи свойств `jmix.*`, XML-namespace расширения `view-ext`, имена артефактов-стартеров и файлов ресурсов, и проверяет, есть ли каждый из них в исходниках Jmix указанного тега. Без Gradle, только чтение файлов и regex; ~6 с на два тега.

## Подготовка исходников (один раз, в репозиторий не коммитятся)

```bash
mkdir -p /workspace/jmix-src && cd /workspace/jmix-src
git clone --depth 1 --branch v2.8.7 https://github.com/jmix-framework/jmix v2.8.7
git clone --depth 1 --branch v3.0.3 https://github.com/jmix-framework/jmix v3.0.3
```

## Запуск

```bash
cd <repo>
python3 evals/fact-check/check_skills.py --skills-dir skills \
    --jmix-src /workspace/jmix-src/v2.8.7 --ref-name 2.x \
    --jmix-src /workspace/jmix-src/v3.0.3 --ref-name 3.0
```

Один источник: `python3 evals/fact-check/check_skills.py --jmix-src /path/to/jmix [--ref-name 2.x]`. Без `--skills-dir` берётся `<repo>/skills`. `--show-skipped` показывает и внешние/игнорируемые идентификаторы, `--json FILE` пишет результат в JSON.

## Результат и статусы

Таблица: identifier | kind | skill | <ref>… | where found | status.

- `ok` — найден во всех указанных ref;
- `version-only` — найден только в части ref;
- `MISSING` — не найден ни в одном; код выхода 1, если есть хотя бы один Jmix-идентификатор с этим статусом;
- `external` — Spring / Vaadin / JPA / Gradle: не проверяется, не влияет на код выхода (список `EXTERNAL` в скрипте);
- `ignored` — примеры из документации, классы шаблонов приложения, имена скиллов toolkit (список `IGNORE`).

## Ограничения

- Проверяется существование имени, а не смысл утверждения: например, что метод читает свойство через `JmixModules`, а не `Environment`, скрипт не видит. Такие вещи разбираются вручную (см. REPORT.md).
- Методы ищутся регуляркой по телу файла, где объявлен класс; перегрузки и унаследованные методы не различаются.
- Тестовые и шаблонные файлы (`src/test`, `jmix-templates`) используются только как запасной источник для файлов ресурсов (пометка `test/template only`).
