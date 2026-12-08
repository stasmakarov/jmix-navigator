# Форумы Jmix → боли → скиллы

Анализ тем с [forum.jmix.io](https://forum.jmix.io) (EN, Support) и [forum.jmix.ru](https://forum.jmix.ru) (RU, «Вопросы и проблемы») с 01.12.2023, чтобы выбрать, какие скиллы для агента стоит писать. Срез от 08.12.2026 (MSK).

- [PROPOSAL.md](PROPOSAL.md) — метод, кластеры, ранжированный список из 12 скиллов, ограничения.
- [topics.csv](topics.csv) — 2522 темы: язык, id, URL, заголовок, теги, просмотры, ответы, решено, версия Jmix, кластер, признак исключения (Jmix 1.x/CUBA/Vaadin 8).
- Первые три скилла из предложения написаны: [`skills/`](../../../skills) (`jmix-extend-addon-views-entities`, `jmix-spring-security-chains`, `jmix-composite-addon-modules`). Блоки «With Jmix Navigator» в них — планы, не реализация.

## Как перезапустить

Нужен Python 3.9+, зависимостей нет. Скрипты кладут кэш в `raw/` рядом с собой (в git не входит, см. `.gitignore`).

```bash
cd docs/research/forum-pain-points
python3 collect.py lists     # списки тем по категориям (~1 запрос/с, User-Agent задан в скрипте)
python3 collect.py topics    # детали тем по убыванию просмотров; можно прервать (Ctrl+C), кэш сохраняется
python3 build_csv.py         # raw/ → topics.csv (кластеры из clusters.py)
```

`collect.py topics` по умолчанию тянет все темы (~40 минут и больше); для среза по просмотрам прервать раньше. `build_csv.py` корректно работает и с частично скачанными темами (у них будут пустые версия и текст). Кластеры — по ключевым словам (`clusters.py`), числа приблизительные.
