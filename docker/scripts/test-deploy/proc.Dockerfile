# Fake worker/migrate image for docker/scripts/test-deploy.sh.
# MODE=once exits 0 right away (migrate); otherwise runs until SIGTERM (worker).
FROM busybox:1.37
ARG MODE=loop
ENV MODE=${MODE}
CMD ["sh", "-c", "[ \"$MODE\" = once ] && exit 0; trap 'exit 0' TERM; while :; do sleep 1; done"]
