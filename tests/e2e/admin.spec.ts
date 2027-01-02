import { test, expect, type Page } from "@playwright/test";

async function mockStaffSession(page: Page, authenticated = false) {
  await page.route("**/auth/admin/session", (route) =>
    route.fulfill({
      json: {
        authenticated,
        mode: authenticated ? "oidc" : null,
        oidcEnabled: true,
        devEnabled: false,
      },
    }),
  );
  await page.route("**/auth/admin/login?*", async (route) => {
    const redirect = new URL(route.request().url()).searchParams.get(
      "redirect",
    );
    expect(redirect).toBe("/admin/products");
    authenticated = true;
    await route.fulfill({ status: 302, headers: { location: redirect! } });
  });
  await page.route("**/auth/admin/logout", async (route) => {
    expect(route.request().method()).toBe("POST");
    authenticated = false;
    await route.fulfill({ json: {} });
  });
  await page.route("**/api/v1/admin/me", (route) =>
    route.fulfill({
      json: {
        displayName: "Staff User",
        roles: ["admin"],
        permissions: ["catalog:read", "catalog:write"],
      },
    }),
  );
  await page.route("**/api/v1/admin/catalog", async (route) => {
    expect(authenticated).toBe(true);
    expect(route.request().headers().authorization).toBeUndefined();
    await route.fulfill({
      json: {
        products: [
          {
            id: "product-1",
            code: "test",
            name: "Test product",
            status: "active",
          },
        ],
      },
    });
  });
}

test("staff can sign in without a dev account and disconnect", async ({
  page,
}) => {
  await mockStaffSession(page);
  await page.goto("/admin/products");
  const signIn = page.getByRole("button", {
    name: "Войти через единый аккаунт",
  });
  await expect(signIn).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Войти как разработчик" }),
  ).toHaveCount(0);
  await signIn.click();
  await expect(
    page.getByRole("cell", { name: /^Test product Скопировать$/ }),
  ).toBeVisible();
  await page.goto("/admin/settings");
  const signedOut = page.waitForResponse(
    (response) =>
      response.url().endsWith("/auth/admin/logout") && response.ok(),
  );
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  await signedOut;
  await page.goto("/admin/products");
  await expect(signIn).toBeVisible();
  await expect(
    page.getByRole("cell", { name: /^Test product Скопировать$/ }),
  ).toHaveCount(0);
});

test("staff session survives reload and remains available in settings", async ({
  page,
}) => {
  await mockStaffSession(page, true);
  await page.goto("/admin/products");
  const product = page.getByRole("cell", {
    name: /^Test product Скопировать$/,
  });
  await expect(product).toBeVisible();
  await page.reload();
  await expect(product).toBeVisible();

  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Настройки" })
    .click();
  await expect(page).toHaveURL(/\/admin\/settings$/);
  await expect(
    page.getByRole("heading", { name: "Настройки администратора" }),
  ).toBeVisible();
  await expect(
    page.getByText("Staff User", { exact: true }).last(),
  ).toBeVisible();
});
