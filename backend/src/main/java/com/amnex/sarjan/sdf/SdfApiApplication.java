package com.amnex.sarjan.sdf;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@EnableScheduling
@SpringBootApplication
public class SdfApiApplication {

	public static void main(String[] args) {
		SpringApplication.run(SdfApiApplication.class, args);
	}

}
