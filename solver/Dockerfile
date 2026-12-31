FROM python:3.13-slim
WORKDIR /app
COPY pyproject.toml ./
COPY roostr_solver ./roostr_solver
RUN pip install --no-cache-dir .
EXPOSE 8000
# PORT kan de hostingdienst zetten; lokaal is het 8000.
CMD ["sh", "-c", "exec uvicorn roostr_solver.api:app --host 0.0.0.0 --port ${PORT:-8000}"]
