document.addEventListener("DOMContentLoaded", () => {
    const navbar = document.querySelector(".navbar");
    const menuToggle = document.getElementById("menuToggle");
    const checkinModal = document.getElementById("checkinModal");
    const openCheckin = document.getElementById("openCheckin");
    const closeCheckin = document.getElementById("closeCheckin");
    const progressText = document.getElementById("progressText");
    const charCount = document.getElementById("charCount");
    const saveProgress = document.getElementById("saveProgress");
    const saveMessage = document.getElementById("saveMessage");
    const toast = document.getElementById("toast");

    // Navbar depth on scroll
    const handleScroll = () => {
        navbar?.classList.toggle("scrolled", window.scrollY > 12);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    // Mobile navigation
    menuToggle?.addEventListener("click", () => {
        const open = navbar.classList.toggle("menu-open");
        menuToggle.setAttribute("aria-expanded", String(open));
    });

    document.querySelectorAll(".desktop-nav a").forEach(link => {
        link.addEventListener("click", () => {
            navbar?.classList.remove("menu-open");
            menuToggle?.setAttribute("aria-expanded", "false");
        });
    });

    // Gentle reveal animations
    const revealItems = document.querySelectorAll(".reveal");
    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver((entries, obs) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("is-visible");
                    obs.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });

        revealItems.forEach(item => observer.observe(item));
    } else {
        revealItems.forEach(item => item.classList.add("is-visible"));
    }

    // Modal
    const openModal = () => {
        checkinModal?.classList.add("is-open");
        checkinModal?.setAttribute("aria-hidden", "false");
        document.body.style.overflow = "hidden";
        setTimeout(() => progressText?.focus(), 250);
    };

    const closeModal = () => {
        checkinModal?.classList.remove("is-open");
        checkinModal?.setAttribute("aria-hidden", "true");
        document.body.style.overflow = "";
        if (saveMessage) saveMessage.textContent = "";
    };

    openCheckin?.addEventListener("click", openModal);
    closeCheckin?.addEventListener("click", closeModal);

    document.querySelectorAll("[data-close-modal]").forEach(element => {
        element.addEventListener("click", closeModal);
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && checkinModal?.classList.contains("is-open")) {
            closeModal();
        }
    });

    // Character counter
    progressText?.addEventListener("input", () => {
        if (charCount) charCount.textContent = progressText.value.length;
    });

    // Demo save — later replace with fetch("/api/progress", ...)
    saveProgress?.addEventListener("click", () => {
        const text = progressText.value.trim();

        if (!text) {
            saveMessage.textContent = "Write one small thing first.";
            progressText.focus();
            return;
        }

        localStorage.setItem("grow-demo-progress", text);
        saveMessage.textContent = "Saved for this demo. Tomorrow, add the real backend.";
        showToast("Your small step is recorded ✦");

        setTimeout(closeModal, 1100);
    });

    // Encourage buttons
    document.querySelectorAll(".encourage-button").forEach(button => {
        button.addEventListener("click", () => {
            const active = button.classList.toggle("encouraged");
            button.innerHTML = active ? "♥ <span>Encouraged</span>" : "♡ <span>Encourage</span>";
            showToast(active ? "A little encouragement sent ✦" : "Encouragement removed");
        });
    });

    // Play buttons are visual-only for now.
    document.querySelectorAll(".play-button").forEach(button => {
        button.addEventListener("click", () => {
            const playing = button.classList.toggle("playing");
            button.textContent = playing ? "Ⅱ" : "▶";
            showToast(playing ? "Demo voice note playing…" : "Paused");
        });
    });

    // Verse share demo
    document.getElementById("shareVerse")?.addEventListener("click", async () => {
        const verse = "Let us not become weary in doing good — Galatians 6:9";
        try {
            if (navigator.share) {
                await navigator.share({ title: "Today's verse", text: verse });
                return;
            }
            await navigator.clipboard.writeText(verse);
            showToast("Verse copied to your clipboard ✦");
        } catch {
            showToast("Today's verse: Galatians 6:9");
        }
    });

    // Song recommendation demo
    document.getElementById("recommendSong")?.addEventListener("click", () => {
        showToast("Song recommendations are coming in the next step.");
    });

    // Very subtle cursor movement for the hero card.
    // Disabled for touch devices and reduced-motion users.
    const stage = document.querySelector(".hero-stage");
    const preview = document.querySelector(".journey-preview");

    if (
        stage &&
        preview &&
        window.matchMedia("(pointer: fine)").matches &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
        stage.addEventListener("pointermove", event => {
            const rect = stage.getBoundingClientRect();
            const x = (event.clientX - rect.left) / rect.width - 0.5;
            const y = (event.clientY - rect.top) / rect.height - 0.5;

            preview.style.transform =
                `rotate(${x * 4 + 3}deg) translate(${x * 6}px, ${y * 6}px)`;
        });

        stage.addEventListener("pointerleave", () => {
            preview.style.transform = "rotate(3deg)";
        });
    }

    function showToast(message) {
        if (!toast) return;

        toast.textContent = message;
        toast.classList.add("show");

        clearTimeout(window.__growToastTimer);
        window.__growToastTimer = setTimeout(() => {
            toast.classList.remove("show");
        }, 2600);
    }
});
