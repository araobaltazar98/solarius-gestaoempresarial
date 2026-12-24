FROM postgres:16-alpine
COPY docker/backup.sh /backup.sh
CMD ["sh", "/backup.sh"]
