<?php
    class ControllerExtensionModuleFancourier extends Controller{


        public function saveLocker() {
            $this->response->addHeader('Content-Type: application/json');
            $this->session->data['fancourier_locker'] = [
                'id'     => isset($this->request->post['locker_id'])     ? $this->request->post['locker_id']     : '',
                'code'   => isset($this->request->post['locker_code'])   ? $this->request->post['locker_code']   : '',
                'name'   => isset($this->request->post['locker_name'])   ? $this->request->post['locker_name']   : '',
                'county' => isset($this->request->post['locker_county']) ? $this->request->post['locker_county'] : '',
                'city'   => isset($this->request->post['locker_city'])   ? $this->request->post['locker_city']   : '',
            ];
            $this->response->setOutput(json_encode(['success' => true]));
        }

        public function pudo() {
            $this->response->addHeader('Content-Type: application/json');

            // Serve from cache (lockers change rarely)
            $cached = $this->cache->get('fancourier.pudo.fanbox');
            if ($cached !== false) {
                $this->response->setOutput($cached);
                return;
            }

            $clientId = FAN_CLIENT;
            $username = FAN_USER;
            $password = FAN_PASSWORD;

            require_once(DIR_SYSTEM . 'library/vendor/fancourier/src/autoload.php');

            // Reuse cached API token (valid ~24 h) to avoid a login round-trip every request
            $apiToken = $this->cache->get('fancourier.api_token');

            $fan = new \Fancourier\Fancourier($clientId, $username, $password, $apiToken ?: '');
            $fan->setVerify(false, false);

            $request = new \Fancourier\Request\GetPudo();
            $request->setType(\Fancourier\Request\AbstractRequest::PUDO_FANBOX);

            $response = $fan->getPudo($request);

            if (!$response->isOk()) {
                $this->response->setOutput(json_encode(['error' => $response->getErrorMessage()]));
                return;
            }

            // Persist the bearer token so the next call skips the login step
            $freshToken = $fan->getToken();
            if ($freshToken) {
                $this->cache->set('fancourier.api_token', $freshToken, 82800); // 23 h
            }

            // Use raw data so we can access the 'code' field (not exposed by Pudo object)
            $rawData = $response->getData();
            $rawItems = isset($rawData['data']) ? $rawData['data'] : [];
            $codeMap = [];
            foreach ($rawItems as $rd) {
                if (!empty($rd['id'])) {
                    $codeMap[$rd['id']] = $rd['code'] ?? $rd['id'];
                }
            }

            $lockers = [];
            foreach ($response->getAll() as $pudoId => $pudo) {
                $addr   = $pudo->getAddress();
                $county = '';
                $city   = '';
                $street = '';

                if (is_array($addr)) {
                    $county = $addr['county']     ?? $addr['judet']      ?? $addr[0] ?? '';
                    $city   = $addr['locality']   ?? $addr['city']       ?? $addr['localitate'] ?? $addr[1] ?? '';
                    $street = $addr['street']     ?? $addr['strada']     ?? $addr[2] ?? '';
                }

                if (empty($county)) {
                    $county = $pudo->getRoutingLocation();
                }

                $lockers[] = [
                    'id'     => $pudoId,
                    'code'   => $codeMap[$pudoId] ?? $pudoId,
                    'name'   => $pudo->getName(),
                    'county' => $county,
                    'city'   => $city,
                    'street' => $street,
                    'lat'    => $pudo->getLatitude(),
                    'lng'    => $pudo->getLongitude(),
                ];
            }

            $output = json_encode(['lockers' => $lockers]);
            $this->cache->set('fancourier.pudo.fanbox', $output, 86400); // 24 h
            $this->response->setOutput($output);
        }

        public function generateOrder($route, $data){
            $this->load->model('checkout/order');
            $this->load->model('catalog/product');

            $orderId = $data[0];
            $orderInfo = $this->model_checkout_order->getOrder($orderId);
            $productsInfo = $this->model_checkout_order->getOrderProducts($orderId);
            $totalInfo = $this->model_checkout_order->getOrderTotals($orderId);

            $weight = 0 ;
            $content = "";
            $k = 0;

            $height = array();
            $lenght = array();
            $width = array();

            foreach($productsInfo as $productInfo){
                $productOrderInfo = $this->model_catalog_product->getProduct($productInfo["product_id"]);

                $weight += $productOrderInfo["weight"];
                $content = $content.$productInfo["quantity"]." X ".$productInfo["name"].", ";

                $height[$k] = number_format($productOrderInfo["height"],2);
                $lenght[$k] = number_format($productOrderInfo["length"],2);
                $width [$k] = number_format($productOrderInfo["width"],2);
                $k++;
            }

            $maxLenght = max(array_merge($height, $lenght, $width));
            $widthSum = array_sum($width);
            $heightSum = array_sum($height);

            $weight = number_format(round((float) $weight,0), 0, '.', '');

            if(strpos($orderInfo["shipping_code"],"fancourier") !== false){

                $serviceName = $orderInfo["shipping_method"];
                $service= $this->db->query("SELECT fancourier_id  FROM `" . DB_PREFIX . "fancourier_service` WHERE fancourier_name = '".$serviceName."'");

                $serviceId = $service->row["fancourier_id"];
                $lockerSession = isset($this->session->data['fancourier_locker']) ? $this->session->data['fancourier_locker'] : [];
                $lockerId      = isset($lockerSession['id'])     && $lockerSession['id']     !== '' ? $lockerSession['id']     : null;
                $lockerCode    = isset($lockerSession['code'])   && $lockerSession['code']   !== '' ? $lockerSession['code']   : null;
                $lockerName    = isset($lockerSession['name'])   && $lockerSession['name']   !== '' ? $lockerSession['name']   : null;
                $lockerCounty  = isset($lockerSession['county']) ? $lockerSession['county']  : '';
                $lockerCity    = isset($lockerSession['city'])   ? $lockerSession['city']    : '';

                $recipientStreet = $orderInfo["shipping_address_1"]. " ". $orderInfo["shipping_address_2"];
                $recipientCounty = $orderInfo["shipping_zone"];
                $recipientLocality = $orderInfo["shipping_city"];
                if(( $serviceId == '27' || $serviceId == '28' ) &&  $lockerName != null){
                    $recipientStreet   = $lockerName;
                    $recipientCounty   = $lockerCounty;
                    $recipientLocality = $lockerCity;
                }

                $orderDetails["serviceTypeId"] =  $serviceId;
                $orderDetails["recipientName"] =   $orderInfo["shipping_firstname"].' '.$orderInfo["shipping_lastname"];
                $orderDetails["recipientContactPerson"] =  "";
                $orderDetails["recipientPhone"] = $orderInfo["telephone"];
                $orderDetails["recipientEmail"] =  $orderInfo["email"];
                $orderDetails["recipientStreet"] =  $recipientStreet;
                $orderDetails["recipientZipCode"] =  $lockerName != null ? '' : $postalcode = str_pad($orderInfo["shipping_postcode"], 6 ,"0");
                $orderDetails["recipientLocality"] =  $recipientLocality;
                $orderDetails["recipientCounty"] =  $recipientCounty;
                $orderDetails["weight"] = $weight > 0 ? $weight : 1;
                $orderDetails["length"] =  $maxLenght;
                $orderDetails["height"] =  $heightSum;
                $orderDetails["width"] =  $widthSum;
                $orderDetails["total_products"] =  round($totalInfo[0]["value"],2);
                $orderDetails["total_shipping"] = round($totalInfo[1]["value"],2);
                $orderDetails["total_paid"] = round($totalInfo[2]["value"],2);
                $orderDetails["content"] = $content;
                $orderDetails["payByCard"] = $orderInfo["payment_code"] == 'cod' ? 0 : 1;

                $username = $this->config->get('shipping_fancourier_username');
                $parola = $this->config->get('shipping_fancourier_password');
                $clientid = $this->config->get('shipping_fancourier_clientid');

                // Always save locker data to DB
                $this->db->query("INSERT INTO `" . DB_PREFIX . "fancourier_order_info` SET
                    id_order      = '" . $this->db->escape($orderId) . "',
                    fan_AWB       = '',
                    locker_id     = '" . $this->db->escape($lockerId   ?: '') . "',
                    locker_code   = '" . $this->db->escape($lockerCode ?: '') . "',
                    locker_name   = '" . $this->db->escape($lockerName ?: '') . "',
                    locker_county = '" . $this->db->escape($lockerCounty) . "',
                    locker_city   = '" . $this->db->escape($lockerCity) . "'
                ");
                unset($this->session->data['fancourier_locker']);
            }
            //$this->load->model('sale/order');
        }
    }
?>
