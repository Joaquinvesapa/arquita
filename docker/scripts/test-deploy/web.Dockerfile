# Fake app/landing image for docker/scripts/test-deploy.sh: serves HTTP on PORT.
# HEALTH=broken: the healthcheck always fails. SMOKE=broken: healthy, but `/` answers 404.
FROM busybox:1.37
ARG PORT=3001
ARG HEALTH=ok
ARG SMOKE=ok
ENV PORT=${PORT} HEALTH=${HEALTH}
RUN mkdir -p /www && echo ok > /www/health.txt \
  && if [ "$SMOKE" = ok ]; then echo ok > /www/index.html; fi
HEALTHCHECK --interval=1s --timeout=2s --retries=2 \
  CMD [ "$HEALTH" = ok ] && wget -q -O /dev/null "http://127.0.0.1:$PORT/health.txt" || exit 1
CMD ["sh", "-c", "exec httpd -f -p \"$PORT\" -h /www"]
