/* =========================================================
   GLOBAL STATE
========================================================= */
let roleConfig = {};
let portfolioData = {}; //from JSON
let currentRole = "pm";
let activeSkill = null;
let skillsData = {}; //from JSON
let testimonialsData = []; //from JSON
let certificationsData = []; //from JSON
let credentialSummaries = {};
let previousScrollPosition = null;
let lastFocusedElement = null;

/* =========================================================
   DOM REFERENCES (SAFE TO RESOLVE ON LOAD)
========================================================= */
const cardsContainer = document.querySelector(".cards");

const resumeDownload = document.getElementById("resume-download");
const skillsList = document.querySelector(".skills-list");
const testimonialsGrid = document.querySelector(".testimonials-grid");

/* =========================================================
   LOAD DATA
========================================================= */
async function loadPortfolioData() {
  try {
    const response = await fetch("data/portfolio.json");
    const data = await response.json();

    impactMetrics = data.impactMetrics || [];
    roleConfig = data.roles || {};
    portfolioData = data.portfolio || [];
    skillsData = data.skills || {};
    testimonialsData = data.testimonials || [];
    certificationsData = data.certifications || [];
    credentialSummaries = data.credentialSummaries || {};

    renderCertifications(currentRole);

    // Detect role from URL
    const params = new URLSearchParams(window.location.search);
    currentRole = params.get("role") || "pm";

    if (!roleConfig[currentRole]) {
      currentRole = "all";
    }

    renderRoleDropdown(); //Renders Role selected in top nav menu

    applyRole(currentRole);

    //Carousel
    // initTestimonialCarousel();
  } catch (err) {
    console.error("❌ Failed to load portfolio data", err);
  }
}

window.addEventListener("load", loadPortfolioData);

/* =========================================================
   APPLY ROLE (SINGLE SOURCE OF TRUTH)
========================================================= */
function applyRole(role) {
  if (!roleConfig[role]) role = "all";
  currentRole = role;

  // Update URL
  const url = new URL(window.location);
  role === "all"
    ? url.searchParams.delete("role")
    : url.searchParams.set("role", role);
  history.replaceState({}, "", url);

  renderRoleContent(role);

  // Resume
  if (resumeDownload) {
    resumeDownload.href =
      roleConfig[role]?.resume || roleConfig["all"]?.resume || "#";
  }
  // Impact Cards
  renderImpact(role);

  // Portfolio
  renderCards(role);

  //Skills
  activeSkill = null;
  renderSkills(role);

  //Testimonials
  renderTestimonials(role);

  // Delay ensures DOM is fully painted
  setTimeout(() => {
    initTestimonialCarousel();
  }, 0);

  // Analytics
  trackRoleView(role);

  // Certifications
  renderCertifications(role);

  //Credential Summary
  updateCredentialSummary(role);

  //Initial Visit Onboarding
  initOnboarding();
}

/* =========================================================
   CREDENTIAL SUMMARY
========================================================= */
function updateCredentialSummary(role) {
  const el = document.getElementById("credential-summary");
  if (!el) return;

  el.textContent = credentialSummaries[role] || credentialSummaries.all;
}

/* =========================================================
   Render Impact Metrics
========================================================= */
function renderImpact(role = currentRole) {
  const grid = document.querySelector(".impact-grid");
  if (!grid) return;

  grid.innerHTML = "";

  const sorted = [...impactMetrics].sort((a, b) => {
    const aMatch = role === "all" || a.roles.includes(role);
    const bMatch = role === "all" || b.roles.includes(role);

    return bMatch - aMatch;
  });

  sorted.forEach((metric) => {
    const relevant = role === "all" || metric.roles.includes(role);

    const card = document.createElement("div");
    card.className = "impact-card";

    if (relevant) {
      card.classList.add("role-relevant");
    } else {
      card.classList.add("role-dim");
    }

    card.innerHTML = `
      <i class="fa-solid ${metric.icon} impact-icon"></i>

      <div class="impact-number">
        ${metric.value}
      </div>

      <div class="impact-label">
        ${metric.label}
      </div>
    `;

    card.addEventListener("click", () => {
      openProjectModal(metric.project);
    });

    grid.appendChild(card);
  });
}

/* =========================================================
   RENDER PORTFOLIO
========================================================= */
function renderCards(role = "all") {
  if (!cardsContainer) return;

  cardsContainer.innerHTML = "";

  // const sorted = [...portfolioData].sort((a, b) => {
  //   const aMatch = role === "all" || a.roles.includes(role);
  //   const bMatch = role === "all" || b.roles.includes(role);
  //   return bMatch - aMatch;
  // });

  const sorted = [...portfolioData].sort((a, b) => {
    const aRoleMatch = role === "all" || a.roles.includes(role);
    const bRoleMatch = role === "all" || b.roles.includes(role);

    const aSkillMatch =
      !activeSkill || a.details?.skills?.includes(activeSkill);

    const bSkillMatch =
      !activeSkill || b.details?.skills?.includes(activeSkill);

    // 🔥 Priority 1: Skill match
    if (aSkillMatch !== bSkillMatch) {
      return bSkillMatch - aSkillMatch;
    }

    // 🔥 Priority 2: Role match
    if (aRoleMatch !== bRoleMatch) {
      return bRoleMatch - aRoleMatch;
    }

    return 0;
  });

  sorted.forEach((project) => {
    const matchesRole = role === "all" || project.roles.includes(role);

    const matchesSkill =
      !activeSkill || project.details?.skills?.includes(activeSkill);

    const isEmphasized = matchesRole && matchesSkill;

    const card = document.createElement("div");
    card.className = "card";
    card.classList.toggle("deemphasized", !isEmphasized);
    card.dataset.projectId = project.id;

    const roleHighlights =
      role !== "all" && Array.isArray(project.highlights?.[role])
        ? project.highlights[role]
        : [];

    card.innerHTML = `
      <div class="card-impact">${project.impact || ""}</div>
      <h3>${project.title}</h3>
      <p class="card-summary">
        ${project.summary}</p>

      ${
        roleHighlights.length
          ? `<ul class="role-highlights">
              ${roleHighlights.map((h) => `<li>${h}</li>`).join("")}
            </ul>`
          : ""
      }
    `;

    card.addEventListener("click", () => openProjectModal(project.id));

    cardsContainer.appendChild(card);
  });
}

/* =========================================================
   RENDER SKILLS
========================================================= */

function getAllSkills(role = "all") {
  const primary = new Set();
  const secondary = new Set();

  portfolioData.forEach((project) => {
    const skills = project.details?.skills || [];

    skills.forEach((skill) => {
      const isRoleMatch = role === "all" || project.roles?.includes(role);

      if (isRoleMatch) {
        primary.add(skill);
        secondary.delete(skill); // 🔥 ensure no duplication
      } else {
        // Only add to secondary if NOT already primary
        if (!primary.has(skill)) {
          secondary.add(skill);
        }
      }
    });
  });

  return {
    primary: Array.from(primary).sort(),
    secondary: Array.from(secondary).sort(),
  };
}

function renderSkills(role = currentRole) {
  if (!skillsList) return;

  skillsList.innerHTML = "";

  const { primary, secondary } = getAllSkills(role);

  const orderedSkills = [...primary, ...secondary];

  orderedSkills.forEach((skill) => {
    const li = document.createElement("li");
    li.textContent = skill;

    const isPrimary = primary.includes(skill);
    const isSecondary = secondary.includes(skill);

    if (skill === activeSkill) {
      li.classList.add("active");
    } else if (isPrimary && role !== "all") {
      li.classList.add("primary");
    } else if (isSecondary && role !== "all") {
      li.classList.add("secondary");

      // Optional UX improvement
      li.title = "No portfolio examples for the selected role";
    }

    // Only attach click handler to usable skills
    if (!isSecondary) {
      li.addEventListener("click", () => {
        const isDeselecting = activeSkill === skill;
        //  Save where user was
        previousScrollPosition = window.scrollY;

        activeSkill = activeSkill === skill ? null : skill;

        renderSkills(role);
        renderCards(role);
        if (!isDeselecting) {
          const el = document.getElementById("portfolio");
          if (el) {
            const yOffset = -10; // adjust this was -80
            const y =
              el.getBoundingClientRect().top + window.pageYOffset + yOffset;

            window.scrollTo({ top: y, behavior: "smooth" });
          }
          showReturnButton(activeSkill);
        } else {
          // Optional: hide button if user manually deselects
          const btn = document.getElementById("return-to-position");
          if (btn) {
            btn.classList.remove("show");
            setTimeout(() => btn.classList.add("hidden"), 250);
          }
        }
      });
    }

    skillsList.appendChild(li);
  });
}

/* =========================================================
   RENDER TESTIMONIALS
========================================================= */
function renderTestimonials(role = "all") {
  if (!testimonialsGrid) return;

  testimonialsGrid.innerHTML = "";

  const sorted = [...testimonialsData].sort((a, b) => {
    const aMatch = role === "all" || a.roles.includes(role);
    const bMatch = role === "all" || b.roles.includes(role);
    return bMatch - aMatch;
  });

  sorted.forEach((t) => {
    const isMatch = role === "all" || t.roles.includes(role);

    const card = document.createElement("div");
    card.className = "testimonial-card";
    card.style.opacity = isMatch ? "1" : "0.45";

    card.innerHTML = `
      <p class="testimonial-quote">“${t.quote}”</p>
      <div class="testimonial-person">
        <img src="${t.image}" alt="${t.name}" />
        <div>
          <div class="testimonial-name">${t.name}</div>
          <div class="testimonial-title">
            ${t.title} · ${t.company}
          </div>
        </div>
      </div>
    `;

    testimonialsGrid.appendChild(card);
  });
}

/* =========================================================
   ANALYTICS (LIGHTWEIGHT)
========================================================= */
function trackRoleView(role) {
  if (typeof gtag === "function") {
    gtag("event", "role_view", {
      role_selected: role,
    });
  }

  if (resumeDownload) {
    resumeDownload.addEventListener("click", () => {
      if (typeof gtag === "function") {
        gtag("event", "resume_download", {
          role: currentRole,
        });
      }
    });
  }

  console.info("[analytics] role_view:", role);
}

/* =========================================================
   THEME TOGGLE (Dark mode - not currently enabled)
========================================================= */
const toggleButton = document.getElementById("theme-toggle");
const rootElement = document.documentElement;

if (toggleButton) {
  const savedTheme = localStorage.getItem("theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

  if (savedTheme) {
    rootElement.setAttribute("data-theme", savedTheme);
  } else if (prefersDark) {
    rootElement.setAttribute("data-theme", "dark");
  }

  updateToggleText();

  toggleButton.addEventListener("click", () => {
    const isDark = rootElement.getAttribute("data-theme") === "dark";
    const newTheme = isDark ? "light" : "dark";
    rootElement.setAttribute("data-theme", newTheme);
    localStorage.setItem("theme", newTheme);
    updateToggleText();
  });
}

function updateToggleText() {
  if (!toggleButton) return;
  const isDark = rootElement.getAttribute("data-theme") === "dark";
  toggleButton.textContent = isDark ? "☀️ Light Mode" : "🌙 Dark Mode";
}

/* =========================================================
   MOBILE NAV DRAWER
========================================================= */
const hamburger = document.getElementById("hamburger");
const navLinks = document.getElementById("nav-links");

if (hamburger && navLinks) {
  hamburger.addEventListener("click", () => {
    navLinks.classList.toggle("open");
    hamburger.classList.toggle("open");
  });

  document.querySelectorAll(".nav-links a").forEach((link) => {
    link.addEventListener("click", () => {
      navLinks.classList.remove("open");
      hamburger.classList.remove("open");
    });
  });
}

/* =========================================================
   SCROLL SPY (IntersectionObserver)
========================================================= */

const sections = document.querySelectorAll("section");
const navMenuLinks = document.querySelectorAll(".nav-links a");

const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        const id = entry.target.id;

        navMenuLinks.forEach((link) => {
          link.classList.toggle(
            "active",
            link.getAttribute("href") === `#${id}`,
          );
        });
      }
    });
  },
  {
    root: null,
    rootMargin: "-30% 0px -60% 0px",
    threshold: 0,
  },
);

sections.forEach((section) => observer.observe(section));

/* =========================================================
   MODAL Logic
========================================================= */
const modal = document.getElementById("project-modal");
const modalTitle = document.getElementById("modal-title");
const modalTools = document.getElementById("modal-tools");
const modalClose = document.querySelector(".modal-close");

function openProjectModal(projectId) {
  if (!modal) return;
  if (modal.classList.contains("open")) return;
  lastFocusedElement = document.activeElement;

  const project = portfolioData.find((p) => p.id === projectId);
  if (!project || !project.details) return;
  modal.setAttribute("aria-hidden", "false");

  const d = project.details;

  modalTitle.textContent = project.title;

  document.getElementById("modal-challenge").textContent = d.challenge || "";

  document.getElementById("modal-role").textContent = d.role || "";

  fillList(document.getElementById("modal-actions"), d.actions || []);

  fillList(document.getElementById("modal-results"), d.results || []);

  document.getElementById("modal-skills").textContent = (d.skills || []).join(
    " • ",
  );

  fillList(document.getElementById("modal-tools"), d.tools || []);

  modal.classList.add("open");

  // lock scroll
  const scrollY = window.scrollY;
  document.body.style.position = "fixed";
  document.body.style.top = `-${scrollY}px`;
  document.body.style.width = "100%";
}

function closeProjectModal() {
  // Move focus somewhere safe FIRST
  if (document.activeElement) document.activeElement.blur();

  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");

  // restore scroll position
  const scrollY = parseInt(document.body.style.top || "0") * -1;

  document.body.style.position = "";
  document.body.style.top = "";
  document.body.style.width = "";

  window.scrollTo(0, scrollY);

  if (lastFocusedElement) {
    lastFocusedElement.focus();
  }
}

function fillList(container, items = []) {
  container.innerHTML = "";
  items.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    container.appendChild(li);
  });
}

if (modalClose) {
  modalClose.addEventListener("click", closeProjectModal);
}

if (modal) {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeProjectModal();
  });
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && modal.classList.contains("open")) {
    closeProjectModal();
  }
});

/* =========================================================
   CONTACT BUTTON LOGIC
========================================================= */
const copyBtn = document.getElementById("copy-email");
const emailText = document.getElementById("email-text");

if (copyBtn && emailText) {
  copyBtn.addEventListener("click", async () => {
    const email = emailText.textContent.trim();

    try {
      await navigator.clipboard.writeText(email);
      showCopiedFeedback();
    } catch {
      // Fallback for older browsers
      const tempInput = document.createElement("input");
      tempInput.value = email;
      document.body.appendChild(tempInput);
      tempInput.select();
      document.execCommand("copy");
      document.body.removeChild(tempInput);
      showCopiedFeedback();
    }
  });
}

function showCopiedFeedback() {
  copyBtn.classList.add("copied");
  copyBtn.innerHTML = "✓";

  setTimeout(() => {
    copyBtn.classList.remove("copied");
    copyBtn.innerHTML = '<i class="fa-regular fa-copy"></i>';
  }, 1500);
}

/* =========================================================
   RENDER CERTIFICATIONS LOGIC
========================================================= */

function renderCertifications(role = "all") {
  const featured = document.querySelector(".cert-featured");
  const supporting = document.querySelector(".cert-supporting");
  const historical = document.querySelector(".cert-historical");

  if (!featured || !supporting) return;

  featured.innerHTML = "";
  supporting.innerHTML = "";
  if (historical) historical.innerHTML = "";

  // SORT certifications so role-relevant appear first
  const sortedCerts = [...certificationsData].sort((a, b) => {
    const aMatch = role === "all" || a.roles.includes(role);
    const bMatch = role === "all" || b.roles.includes(role);
    return bMatch - aMatch;
  });

  sortedCerts.forEach((cert) => {
    const matchesRole = role === "all" || cert.roles.includes(role);

    const card = document.createElement("div");
    card.className = "cert-card";

    if (cert.tier === "primary") card.classList.add("primary");

    card.innerHTML = `
      <img src="${cert.image}" alt="${cert.name} badge" />
      <div class="cert-details">
        <strong>${cert.name}</strong>
        <span>${cert.issuer}</span>
        <a href="${cert.url}" target="_blank" rel="noopener">
          Verify Credential
        </a>
      </div>
    `;

    if (!matchesRole) {
      card.style.opacity = "0.4";
    }

    if (cert.tier === "primary") {
      featured.appendChild(card);
    } else if (cert.tier === "supporting") {
      supporting.appendChild(card);
    } else {
      historical?.appendChild(card);
    }
  });
}

/* =========================================================
   RENDER HEADLINE AND ABOUT LOGIC
========================================================= */
function renderRoleContent(role) {
  const headlineContainer = document.getElementById("home-headline");
  const aboutContainer = document.getElementById("about-content");
  const roleLabelEl = document.getElementById("hero-role-label");

  // Fallback safety
  const roleData = roleConfig[role] || roleConfig["all"];
  if (!roleData) return;

  // if (!roleConfig[role]) return;

  /* FADE OUT */
  if (headlineContainer) headlineContainer.style.opacity = 0;
  if (aboutContainer) aboutContainer.style.opacity = 0;

  setTimeout(() => {
    /* HEADLINE */
    if (headlineContainer && Array.isArray(roleConfig[role].headline)) {
      headlineContainer.innerHTML = roleConfig[role].headline
        .map((line) => `<p class="headline-line">${line}</p>`)
        .join("");
    }

    /* ABOUT */
    if (aboutContainer && Array.isArray(roleConfig[role].about)) {
      aboutContainer.innerHTML = roleConfig[role].about
        .map((paragraph) => `<p>${paragraph}</p>`)
        .join("");
    }
    /* FADE IN */
    if (headlineContainer) headlineContainer.style.opacity = 1;
    if (aboutContainer) aboutContainer.style.opacity = 1;
  }, 120);

  /* HERO ROLE LABEL */
  if (roleLabelEl) {
    const label =
      role === "all"
        ? "Sr. Program Manager • UX Program Manager • Sr. Technical Enablement • Site Reliability Engineer"
        : roleData.label;

    // Split on bullets
    const parts = label.split("•");

    roleLabelEl.innerHTML = parts
      .map((part) => `<span class="no-break">${part.trim()}</span>`)
      .join(' <span class="bullet">•</span> ');
  }
}

/* =========================================================
   ADDITIONAL CERTIFICATIONS BUTTON LOGIC
========================================================= */

const toggleHistoricalBtn = document.getElementById("toggle-historical");
const historicalContainer = document.querySelector(".cert-historical");

if (toggleHistoricalBtn && historicalContainer) {
  toggleHistoricalBtn.addEventListener("click", () => {
    const isHidden = historicalContainer.classList.contains("hidden");

    historicalContainer.classList.toggle("hidden");

    toggleHistoricalBtn.textContent = isHidden
      ? "Hide Foundational & Historical Credentials"
      : "View Foundational & Historical Credentials";
  });
}

/* ============================================================
    Clear Filter Reset when a skill is active
============================================================= */
document.getElementById("clear-skill")?.addEventListener("click", () => {
  activeSkill = null;
  renderSkills();
  renderCards(currentRole);
});

/* ============================================================
    Render Role Logic
============================================================= */
function renderRoleDropdown() {
  const dropdown = document.getElementById("role-dropdown");
  if (!dropdown) return;

  dropdown.innerHTML = "";

  Object.entries(roleConfig).forEach(([key, role]) => {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = role.label;
    dropdown.appendChild(option);
  });

  dropdown.value = currentRole;

  dropdown.addEventListener("change", (e) => {
    applyRole(e.target.value);
  });
}

/* ============================================================
    One-time onboarding hint Logic
============================================================= */
function initOnboarding() {
  const onboarding = document.getElementById("role-onboarding");
  const closeBtn = document.getElementById("onboarding-close");

  if (!onboarding || !closeBtn) return;

  const hasSeen = localStorage.getItem("seenRoleOnboarding");

  // Only show first time AND only if role = "all"
  if (!hasSeen && currentRole === "pm") {
    onboarding.classList.remove("hidden");
  }

  closeBtn.addEventListener("click", () => {
    onboarding.classList.add("hidden");
    localStorage.setItem("seenRoleOnboarding", "true");
  });

  // Optional: clicking anywhere closes it
  onboarding.addEventListener("click", (e) => {
    if (e.target.classList.contains("onboarding-overlay")) {
      onboarding.classList.add("hidden");
      localStorage.setItem("seenRoleOnboarding", "true");
    }
  });
}

/* ============================================================
    Carousel Logic
============================================================= */
function initTestimonialCarousel() {
  const grid = document.querySelector(".testimonials-grid");
  const prevBtn = document.getElementById("testimonial-prev");
  const nextBtn = document.getElementById("testimonial-next");

  if (window.innerWidth <= 1000) return;
  if (!grid || !prevBtn || !nextBtn) return;

  const cards = Array.from(grid.querySelectorAll(".testimonial-card"));

  if (!cards.length) return;

  let currentIndex = 0;

  function getCardWidth() {
    return cards[0].getBoundingClientRect().width;
  }

  function updatePosition() {
    grid.style.transition = "transform 0.4s ease";
    grid.style.transform = `translateX(-${currentIndex * getCardWidth()}px)`;
  }

  /* ===== NAVIGATION ===== */

  function next() {
    const maxIndex = cards.length - 3; // show 3 at a time

    if (currentIndex < maxIndex) {
      currentIndex++;
      updatePosition();
    }
  }

  function prev() {
    if (currentIndex > 0) {
      currentIndex--;
      updatePosition();
    }
  }

  nextBtn.onclick = next;
  prevBtn.onclick = prev;

  /* ===== OPTIONAL: DISABLE BUTTONS AT EDGES ===== */

  function updateButtons() {
    const maxIndex = cards.length - 3;

    prevBtn.style.opacity = currentIndex === 0 ? "0.3" : "1";
    nextBtn.style.opacity = currentIndex >= maxIndex ? "0.3" : "1";
  }

  // hook into movement
  const originalUpdate = updatePosition;
  updatePosition = function () {
    originalUpdate();
    updateButtons();
  };

  let startX = 0;
  let startY = 0;
  let isSwiping = false;

  grid.addEventListener("touchstart", (e) => {
    const touch = e.touches[0];
    startX = touch.clientX;
    startY = touch.clientY;
    isSwiping = true;
  });

  grid.addEventListener("touchmove", (e) => {
    if (!isSwiping) return;

    const touch = e.touches[0];
    const diffX = touch.clientX - startX;
    const diffY = touch.clientY - startY;

    // If vertical scroll is stronger → cancel swipe
    if (Math.abs(diffY) > Math.abs(diffX)) {
      isSwiping = false;
    }
  });

  grid.addEventListener("touchend", (e) => {
    if (!isSwiping) return;

    const touch = e.changedTouches[0];
    const diffX = touch.clientX - startX;

    const threshold = 50; // swipe sensitivity

    if (diffX < -threshold) {
      next(); // swipe left
    } else if (diffX > threshold) {
      prev(); // swipe right
    }

    isSwiping = false;
  });

  updateButtons();
}

/* ============================================================
    Return Button Logic
============================================================= */
function showReturnButton(skill) {
  const backToTopBtn = document.getElementById("back-to-top");
  backToTopBtn?.classList.remove("show");
  setTimeout(() => {
    backToTopBtn?.classList.add("hidden");
  }, 250);

  const btn = document.getElementById("return-to-position");
  if (!btn) return;

  const label =
    skill && skill.length > 20 ? skill.substring(0, 20) + "…" : skill;

  btn.textContent = skill ? `↩ Back from "${label}"` : "↩ Return";

  btn.classList.remove("hidden");

  setTimeout(() => {
    btn.classList.add("show");
  }, 50);
}

document.getElementById("return-to-position")?.addEventListener("click", () => {
  const btn = document.getElementById("return-to-position");
  if (previousScrollPosition !== null) {
    window.scrollTo({
      top: previousScrollPosition,
      behavior: "smooth",
    });
  }

  // Clear skill filter
  activeSkill = null;
  renderSkills(currentRole);
  renderCards(currentRole);

  // Fade out immediately on click
  if (btn) {
    btn.classList.remove("show");

    setTimeout(() => {
      btn.classList.add("hidden");
    }, 250); // match your CSS transition timing
  }
});

window.addEventListener("scroll", () => {
  const btn = document.getElementById("return-to-position");
  if (!btn || previousScrollPosition === null) return;

  if (window.scrollY < previousScrollPosition - 50) {
    btn.classList.remove("show");

    setTimeout(() => {
      btn.classList.add("hidden");
    }, 250); // match your CSS transition time
  }
});

/* ============================================================
    Take Me To The Top Button Logic
============================================================= */

const backToTopBtn = document.getElementById("back-to-top");
const returnBtn = document.getElementById("return-to-position");

function updateBackToTopVisibility() {
  if (!backToTopBtn) return;

  const viewportHeight = window.innerHeight;
  const scrollY = window.scrollY;

  const isReturnVisible = returnBtn && returnBtn.classList.contains("show");

  if (scrollY > viewportHeight && !isReturnVisible) {
    backToTopBtn.classList.remove("hidden");

    setTimeout(() => {
      backToTopBtn.classList.add("show");
    }, 50);
  } else {
    backToTopBtn.classList.remove("show");

    setTimeout(() => {
      backToTopBtn.classList.add("hidden");
    }, 250);
  }
}

// Run on scroll
window.addEventListener("scroll", updateBackToTopVisibility);

// Run on page load
window.addEventListener("load", () => {
  if (backToTopBtn) {
    backToTopBtn.classList.remove("show");
    backToTopBtn.classList.add("hidden");
  }

  updateBackToTopVisibility();
});

// For Mobile
window.addEventListener("resize", updateBackToTopVisibility);

backToTopBtn?.addEventListener("click", () => {
  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });

  // Optional: hide immediately on click
  backToTopBtn.classList.remove("show");
  setTimeout(() => {
    backToTopBtn.classList.add("hidden");
  }, 250);
});
