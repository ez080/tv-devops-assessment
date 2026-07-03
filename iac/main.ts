import { App, TerraformStack, TerraformVariable, TerraformOutput } from "cdktf";
import { Construct } from "constructs";
import { AwsProvider } from "@cdktf/provider-aws/lib/provider";
import { Vpc } from "@cdktf/provider-aws/lib/vpc";
import { Subnet } from "@cdktf/provider-aws/lib/subnet";
import { InternetGateway } from "@cdktf/provider-aws/lib/internet-gateway";
import { RouteTable } from "@cdktf/provider-aws/lib/route-table";
import { RouteTableAssociation } from "@cdktf/provider-aws/lib/route-table-association";
import { SecurityGroup } from "@cdktf/provider-aws/lib/security-group";
import { EcrRepository } from "@cdktf/provider-aws/lib/ecr-repository";
import { EcsCluster } from "@cdktf/provider-aws/lib/ecs-cluster";
import { EcsTaskDefinition } from "@cdktf/provider-aws/lib/ecs-task-definition";
import { EcsService } from "@cdktf/provider-aws/lib/ecs-service";
import { IamRole } from "@cdktf/provider-aws/lib/iam-role";
import { IamRolePolicyAttachment } from "@cdktf/provider-aws/lib/iam-role-policy-attachment";

class DevOpsStack extends TerraformStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    const region = new TerraformVariable(this, "aws_region", {
      type: "string",
      default: "us-east-1",
    });

    const imageUri = new TerraformVariable(this, "image_uri", {
      type: "string",
      description: "Docker image URI from ECR",
    });

    new AwsProvider(this, "aws", {
      region: region.value,
    });

    const vpc = new Vpc(this, "vpc", {
      cidrBlock: "10.0.0.0/16",
      enableDnsHostnames: true,
      enableDnsSupport: true,
      tags: { Name: "tv-devops-vpc" },
    });

    const subnet1 = new Subnet(this, "public_subnet_1", {
      vpcId: vpc.id,
      cidrBlock: "10.0.1.0/24",
      availabilityZone: `${region.value}a`,
      mapPublicIpOnLaunch: true,
      tags: { Name: "tv-devops-public-subnet-1" },
    });

    const subnet2 = new Subnet(this, "public_subnet_2", {
      vpcId: vpc.id,
      cidrBlock: "10.0.2.0/24",
      availabilityZone: `${region.value}b`,
      mapPublicIpOnLaunch: true,
      tags: { Name: "tv-devops-public-subnet-2" },
    });

    const igw = new InternetGateway(this, "internet_gateway", {
      vpcId: vpc.id,
      tags: { Name: "tv-devops-igw" },
    });

    const routeTable = new RouteTable(this, "public_route_table", {
      vpcId: vpc.id,
      route: [
        {
          cidrBlock: "0.0.0.0/0",
          gatewayId: igw.id,
        },
      ],
      tags: { Name: "tv-devops-public-rt" },
    });

    new RouteTableAssociation(this, "subnet_1_association", {
      subnetId: subnet1.id,
      routeTableId: routeTable.id,
    });

    new RouteTableAssociation(this, "subnet_2_association", {
      subnetId: subnet2.id,
      routeTableId: routeTable.id,
    });

    const securityGroup = new SecurityGroup(this, "ecs_security_group", {
      name: "tv-devops-ecs-sg",
      vpcId: vpc.id,
      ingress: [
        {
          fromPort: 3000,
          toPort: 3000,
          protocol: "tcp",
          cidrBlocks: ["0.0.0.0/0"],
        },
      ],
      egress: [
        {
          fromPort: 0,
          toPort: 0,
          protocol: "-1",
          cidrBlocks: ["0.0.0.0/0"],
        },
      ],
      tags: { Name: "tv-devops-ecs-sg" },
    });

    const repo = new EcrRepository(this, "ecr_repository", {
      name: "tv-devops-assessment",
      imageTagMutability: "MUTABLE",
      forceDelete: true,
    });

    const cluster = new EcsCluster(this, "ecs_cluster", {
      name: "tv-devops-cluster",
    });

    const executionRole = new IamRole(this, "ecs_task_execution_role", {
      name: "tv-devops-ecs-task-execution-role",
      assumeRolePolicy: JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Principal: { Service: "ecs-tasks.amazonaws.com" },
            Action: "sts:AssumeRole",
          },
        ],
      }),
    });

    new IamRolePolicyAttachment(this, "ecs_execution_policy", {
      role: executionRole.name,
      policyArn:
        "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy",
    });

    const task = new EcsTaskDefinition(this, "task_definition", {
      family: "tv-devops-task",
      requiresCompatibilities: ["FARGATE"],
      networkMode: "awsvpc",
      cpu: "256",
      memory: "512",
      executionRoleArn: executionRole.arn,
      containerDefinitions: JSON.stringify([
        {
          name: "tv-devops-app",
          image: imageUri.value,
          essential: true,
          portMappings: [
            {
              containerPort: 3000,
              hostPort: 3000,
              protocol: "tcp",
            },
          ],
        },
      ]),
    });

    const service = new EcsService(this, "ecs_service", {
      name: "tv-devops-service",
      cluster: cluster.id,
      taskDefinition: task.arn,
      desiredCount: 1,
      launchType: "FARGATE",
      networkConfiguration: {
        subnets: [subnet1.id, subnet2.id],
        securityGroups: [securityGroup.id],
        assignPublicIp: true,
      },
    });

    new TerraformOutput(this, "ecr_repository_url", {
      value: repo.repositoryUrl,
    });

    new TerraformOutput(this, "ecs_cluster_name", {
      value: cluster.name,
    });

    new TerraformOutput(this, "ecs_service_name", {
      value: service.name,
    });
  }
}

const app = new App();
new DevOpsStack(app, "tv-devops-assessment");
app.synth();