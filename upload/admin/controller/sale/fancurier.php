<?php
class ControllerSaleFanCurier extends Controller {
    
    public function fan() 
    {
        $order_id = $this->request->get['order_id'];
	    
	    $order_info = $this->db->query("SELECT order_id, shipping_firstname, shipping_lastname, shipping_address_1, shipping_address_2, shipping_city, shipping_postcode, shipping_zone, shipping_custom_field,email,telephone,payment_code,total,iso_code_2, currency_code, currency_value FROM ".DB_PREFIX."order o inner join ".DB_PREFIX."country c on c.country_id = o.shipping_country_id WHERE order_id='".$order_id."'");
	    
	    if(!$order_info) {
	        die('Nu am gasit comanda!');
	    }
	    
	    $order_info = $order_info->row;
	    
	    if($order_info['currency_code'] == 'EUR') {
	        $curr = $this->db->query("SELECT value FROM ".DB_PREFIX."currency where code='RON'");
	        $curr = $curr->row['value'];
	    }
	    
	    $postcode = $order_info['shipping_postcode'];
	    
	    if(!$postcode) {
	        $postcode = $this->db->query("SELECT postcode FROM ".DB_PREFIX."postcodes WHERE judet='".$order_info['shipping_zone']."' AND oras LIKE '".$order_info['shipping_city']."'");
	        $postcode = isset($postcode->row['postcode']) ? $postcode->row['postcode'] : NULL ;
	    }
	    
	    if(!$postcode) {
	        $postcode = $this->db->query("SELECT postcode FROM ".DB_PREFIX."postcodes WHERE judet='".$order_info['shipping_zone']."' AND oras LIKE '%".$order_info['shipping_city']."%' ORDER BY oras ASC LIMIT 1");
	        $postcode = isset($postcode->row['postcode']) ? $postcode->row['postcode'] : NULL ;
	    }
	    
	    if(!$postcode) {
	        $postcode = $this->db->query("SELECT postcode FROM ".DB_PREFIX."postcodes WHERE judet='".$order_info['shipping_zone']."'  ORDER BY oras ASC LIMIT 1");
	        $postcode = isset($postcode->row['postcode']) ? $postcode->row['postcode'] : NULL ;
	    }
	    $total = $order_info['currency_code']=='RON' ? round($order_info['total']*$order_info['currency_value'],2) : round($order_info['total']*$curr,2);
	    
	    $order = [
	        'order_id'          => $order_info['order_id'],
	        'name'              => $order_info['shipping_firstname'].' '.$order_info['shipping_lastname'],
	        'address'           => $order_info['shipping_address_1'].' '.$order_info['shipping_address_2'],
	        'shipping_city'     => $order_info['shipping_city'],
	        'country_code'      => $order_info['iso_code_2'],
	        'shipping_postcode' => $postcode,
	        'shipping_zone'     => $order_info['shipping_zone'],
	        'telephone'         => $order_info['telephone'],
	        'email'             => $order_info['email'],
	        'total'             => $total,
	        'description'       => 'Order #'.$order_info['order_id'],
	        'company'           => NULL,
	        'payment_code'      => $order_info['payment_code'],
	        'payments'          => ($order_info['payment_code'] == 'mobilpay') ||  ($order_info['payment_code'] == 'vivawallet') ? 0 : $total
	   ];
	   
	   $comp = json_decode($order_info['shipping_custom_field'], true);
	   if(isset($comp['shipping_custom_field']) && strlen($comp['shipping_custom_field'][1]>4)) {
	       $order['company'] = $comp['shipping_custom_field'][1];
	   }
	   
	   // Fetch locker data stored at order placement (if any)
	   $locker_row = $this->db->query("SELECT locker_id, locker_code, locker_name, locker_county, locker_city FROM `" . DB_PREFIX . "fancourier_order_info` WHERE id_order = '" . (int)$order['order_id'] . "' ORDER BY id DESC LIMIT 1");
	   $locker = ($locker_row->num_rows && $locker_row->row['locker_id'] !== '') ? $locker_row->row : null;

	   $this->awb($order, $locker);
    }
    public function awb($order, $locker = null)
    {
        require_once DIR_SYSTEM.'library/vendor/fancourier/src/autoload.php';

        $clientId = FAN_CLIENT;
        $username = FAN_USER;
        $password = FAN_PASSWORD;

        $fan = new Fancourier\Fancourier($clientId, $username, $password,'');

        $fan->getToken(false);

        $request = new Fancourier\Request\CreateAwb();
        $awb = new Fancourier\Objects\AwbIntern();

        if ($locker) {
            // FANbox locker order
            $service = $order['payments'] == 0 ? 'FANbox' : 'FANbox Cont Colector';
            $awb
                ->setService($service)
                ->setPaymentType(Fancourier\Request\CreateAwb::TYPE_SENDER)
                ->setParcels(1)
                ->setWeight(1)
                ->setReimbursement($order['payments'])
                ->setDeclaredValue($order['total'])
                ->setNotes($order['description'])
                ->setContents($order['description'])
                ->setRecipientName($order['name'])
                ->setPhone($order['telephone'])
                ->setEmail($order['email'])
                ->setCounty($locker['locker_county'])
                ->setCity($locker['locker_city'])
                ->setSizes(10,5,1)
                ->setPickupLocation($locker['locker_id'])
                ->addOption('V');
        } else {
        $awb
            ->setService($order['payments'] == 0 ? 'Standard' : 'Cont Colector')
            ->setPaymentType(Fancourier\Request\CreateAwb::TYPE_SENDER)
            ->setParcels(1)
            ->setWeight(1)
            ->setReimbursement($order['payments'])
            ->setDeclaredValue($order['total'])
            ->setNotes($order['description'])
            ->setContents($order['description'])
            ->setRecipientName($order['name'])
            ->setPhone($order['telephone'])
            ->setCounty($order['shipping_zone'])
            ->setCity($order['shipping_city'])
            ->setSizes(10,5,1)
            ->setStreet($order['address'])
            ->setNumber(1);
        }
            
        $request->addAwb($awb);
        
        $response = $fan->createAwb($request);
        if ($response->isOk()) {
            $awb = $response->getData();
            if(strlen($awb[0]['awbNumber']) < 4) {
                echo '<pre>' . var_export($awb, true) . '</pre>'; die;
            }
            $request = new Fancourier\Request\PrintAwb();
            $request->setAwb($awb[0]['awbNumber']);
            $request->setPdf(false);
            $response = $fan->printAwb($request);
            if ($response->isOk()) {
                header_remove();
	            $pdf_file_contents = $response->getData();

		        echo $pdf_file_contents;
		        die();
            } else {
                var_dump($response->getErrorMessage());
            }

        } else {
            var_dump($response->getErrorMessage());
        }
    }
}