-- FANbox Locker Picker — Database Migration
-- Run once on the target database before installing the extension files.
-- Uses table prefix `ocdl_` — adjust if your OpenCart installation uses a different prefix.
--
-- Step 1: Create the three FAN Courier tables (safe to run even if the base
--         extension is already installed — all statements use IF NOT EXISTS).
-- Step 2: Add the FANbox locker columns to fancourier_order_info.

-- ─── Base extension tables ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS `ocdl_fancourier_auth_info` (
    `id`    INT(10)      NOT NULL AUTO_INCREMENT,
    `token` VARCHAR(255) NOT NULL,
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS `ocdl_fancourier_order_info` (
    `id`      INT(11)      NOT NULL AUTO_INCREMENT,
    `id_order` VARCHAR(255) NOT NULL,
    `fan_AWB`  VARCHAR(255) NOT NULL,
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS `ocdl_fancourier_service` (
    `id`             INT(11)      NOT NULL AUTO_INCREMENT,
    `fancourier_id`  INT(11)      NOT NULL,
    `fancourier_name` VARCHAR(255) DEFAULT NULL,
    `name`           VARCHAR(255) DEFAULT NULL,
    `status`         INT(2)       DEFAULT NULL,
    PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

-- ─── FANbox locker columns ───────────────────────────────────────────────────

ALTER TABLE `ocdl_fancourier_order_info`
  ADD COLUMN IF NOT EXISTS `locker_id`     VARCHAR(64)  NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS `locker_code`   VARCHAR(64)  NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS `locker_name`   VARCHAR(255) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS `locker_county` VARCHAR(100) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS `locker_city`   VARCHAR(150) NOT NULL DEFAULT '';

-- ─── Seed FANbox service ─────────────────────────────────────────────────────
-- If you are installing FAN Courier for the first time WITHOUT going through
-- the OpenCart admin install flow, insert the FANbox service manually so the
-- locker option appears in checkout.
-- (The admin install() hook populates all services automatically; skip this
--  INSERT if you plan to use Extensions → Shipping → FAN Courier → Install.)
--
-- INSERT INTO `ocdl_fancourier_service` (fancourier_id, fancourier_name, status)
-- VALUES (8, 'FANbox', 1);
