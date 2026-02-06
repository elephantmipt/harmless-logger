from harmless_logger import init
import random
import time


def main() -> None:
    run = init("./my_project", name="simple-example")
    for step in range(100):
        loss = 1.0 / (step + 1) + random.random() * 0.05
        acc = step / 20 + random.random() * 0.02
        training_step = (step + 1) * 100
        run.log({"loss": loss, "acc": acc, "training_step": training_step}, step=step)
        time.sleep(10)
    run.finish()


if __name__ == "__main__":
    main()
